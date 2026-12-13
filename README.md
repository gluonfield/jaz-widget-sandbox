# Jaz widget sandbox

A Cloudflare Worker that serves the [Jaz #799 bootstrap](https://github.com/gluonfield/jaz/blob/324d593880e6a1759e4ccca5850fa98ec100389e/protocol/mcpapp/sandbox.html) for MCP Apps and Skybridge. It serves one static document. Jaz passes widget HTML and results directly to the frame. The Worker ignores cookies and authorization headers. There are no package dependencies, storage bindings or upstream requests.

| GET or HEAD | Cache policy |
| --- | --- |
| `/mcp-sandbox` | Current Jaz path, no storage |
| `/v1/mcp-sandbox` | Same bytes, public and immutable for one year |

Other paths and nonempty query strings return 404. Unsupported methods on a valid route return 405. The Worker sets no cookies and exposes no API or CORS endpoints.

## Run locally

Use Node.js 22.1 or newer for tests and [Wrangler 4](https://developers.cloudflare.com/workers/wrangler/install-and-update/) for the runtime. With Wrangler on your PATH, run the following from the repository root.

```sh
npm test
npm run dev -- --var FRAME_ANCESTORS:http://127.0.0.1:8000
```

In another terminal, check the headers and compare the served bytes.

```sh
curl -fsSI http://127.0.0.1:8787/v1/mcp-sandbox
curl -fsS http://127.0.0.1:8787/mcp-sandbox | cmp - src/sandbox.html
```

The example permits a test parent at `http://127.0.0.1:8000`. A direct visit displays a blank page. Leave live reload off so the response stays byte-identical.

To check the deployed entry point locally, stop the HTTP server and run Wrangler with the test origins.

```sh
npm run dev -- --local-protocol https --ip 127.0.0.1 --port 18789 --var FRAME_ANCESTORS:https://app.example.org --var SANDBOX_DOMAIN:widgets.example.test
```

Run `npm run test:https` in a second terminal. The checks compare the bundled response with the tested handler for both hostname patterns, including the bootstrap bytes, headers and rejected requests. Only the loopback listener receives traffic.

## Embedding contract

1. [Jaz Web](https://github.com/gluonfield/jaz/blob/324d593880e6a1759e4ccca5850fa98ec100389e/frontend/src/renderer/src/lib/mcpAppSandbox.ts) creates a fresh `https://mcp-<32 lowercase hex digits>.<sandbox_domain>/mcp-sandbox` iframe for each mount. Its sandbox permits scripts and same-origin access. Its referrer policy is `no-referrer`.
2. The bootstrap posts `{ type: 'jaz:sandbox-ready' }`. The parent checks both the source window and exact origin before sending `{ documentHTML }` once to that origin. The bootstrap accepts the first string document from its parent. JSON-RPC then runs directly between the host and the widget.
3. [Jaz builds the document](https://github.com/gluonfield/jaz/blob/324d593880e6a1759e4ccca5850fa98ec100389e/protocol/mcpapp/document.go) with a resource-specific CSP before the bridge. It uses `ui.csp` or legacy `openai/widgetCSP` metadata and enables the Skybridge adapter for `text/html+skybridge`. The HTTP policy limits embedding, sandbox privileges, forms and objects. [CSP policies intersect](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy#multiple_content_security_policies), so adding a restrictive script hash or default fetch policy here would also block the mounted widget.

Desktop serves the same bootstrap under `jaz-widget://`. Native iOS can load the prepared document through its own scheme handler. Neither requires a Worker endpoint. Cloud supplies the prepared HTML and Web sandbox domain.

## Configure an origin

Set `FRAME_ANCESTORS` in [wrangler.jsonc](wrangler.jsonc) to space-separated canonical HTTPS origins of trusted Jaz parents, for example `https://app.example.org https://console.example.org:8443`. Use fully qualified hostnames. Omit paths, trailing slashes, default ports and wildcards. An empty or invalid list denies framing. Loopback HTTP parents work only on a loopback Worker. Keep the sandbox on a dedicated cookieless site with a different registrable domain from every parent.

- **Single origin** uses the enabled `workers_dev` route at `https://jaz-widget-sandbox.<account-subdomain>.workers.dev/mcp-sandbox`. Leave `SANDBOX_DOMAIN` empty. Use this for a fixed-origin test host with trusted fixtures only. All frames share an origin. Stock #799 Web always prefixes a random label, so it cannot use this URL as its `sandbox_domain`.
- **Per-mount origins** require the [wildcard binding](docs/wildcard.md) for Web and Cloud. Keep using the unversioned path for #799. Versioned responses can retain their original framing policy for a year.

Check the [Wrangler identity](https://developers.cloudflare.com/workers/wrangler/commands/general/#whoami) and inspect the local bundle with `wrangler whoami` and `wrangler deploy --dry-run`. When ready to publish to the selected account, `wrangler deploy` uses the checked configuration.

Licensed under [Apache-2.0](LICENSE).
