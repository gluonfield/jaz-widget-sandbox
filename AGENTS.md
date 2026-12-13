# Working on the Jaz widget sandbox

- Keep the Worker standalone, stateless and free of credentials, cookies, upstream requests and package dependencies. Use Web APIs and one statement per line.
- Keep [the Jaz wire contract](https://github.com/gluonfield/jaz/tree/main/protocol/mcpapp) aligned across Desktop, Web, Cloud and iOS. The bootstrap is an exact LF copy of `protocol/mcpapp/sandbox.html`. Compare with `cmp src/sandbox.html ../jaz/protocol/mcpapp/sandbox.html` when the projects are siblings.
- Keep the bridge and resource-specific policy in Jaz. The HTTP policy must preserve the declared widget resources and the exact frame origin. Never derive trusted parents from request headers or query strings.
- Preserve released versioned bytes and policy. For a changed bootstrap add a new version, keep the old asset and digest, and update the current route and compatibility notes together.
- Run `npm test`, check the [local HTTP response](README.md#run-locally) and inspect `wrangler deploy --dry-run`. For protocol changes replay both MCP Apps and Skybridge in isolated iframes. Check initialization, input, result, size and blocked undeclared resources.
- Keep temporary fixtures and output under ignored `runs/`. Never commit real payloads, local paths, personal details, account identifiers or private infrastructure.
- Treat deployment, DNS changes and publication as separate release actions.
