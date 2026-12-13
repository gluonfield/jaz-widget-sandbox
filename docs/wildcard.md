# Bind a wildcard widget domain

Use a dedicated cookieless zone on a different registrable domain from Jaz. The examples use `example.net` for widgets and `https://app.example.org` for the trusted parent. Substitute your own values.

1. Create a [proxied wildcard DNS record](https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/) named `*` in the sandbox zone. For an originless setup use an [AAAA placeholder](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/) of `100::`. Check that the edge certificate covers `*.example.net`.
2. Configure a [Worker Route](https://developers.cloudflare.com/workers/configuration/routing/routes/) for the wildcard. Cloudflare [Custom Domains require exact hostnames](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Replace the corresponding top-level fields in `wrangler.jsonc` with the following settings.

```json
{
  "workers_dev": false,
  "routes": [
    { "pattern": "*.example.net/*", "zone_name": "example.net" }
  ],
  "vars": {
    "SANDBOX_DOMAIN": "example.net",
    "FRAME_ANCESTORS": "https://app.example.org"
  }
}
```

3. Run `wrangler deploy --dry-run` and inspect the configured bindings. The wildcard takes every path on matching subdomains. Confirm the zone is dedicated to these frames before deploying.
4. Have the Jaz resource endpoint return the bare value `example.net` in `sandbox_domain`. Cloud checks site separation and its allowed parents. Match those parents in `FRAME_ANCESTORS`.

**Shared Cloud routing** needs special care. When Cloud derives both published app URLs and `sandbox_domain` from `JAZ_APP_CONTENT_DOMAIN`, pointing that setting at this Worker would break ticketed app URLs. Keep the existing app route in place and configure Cloud to return a separate widget domain before switching Web traffic. A Cloud build with only the shared setting needs that change first.

After deployment, substitute the real zone and check one valid mount and one API rejection.

```sh
origin=https://mcp-0123456789abcdef0123456789abcdef.example.net
curl -fsSI "$origin/mcp-sandbox"
curl -sSI "$origin/v1/mcp/apps"
```

Expect 200 with the configured `frame-ancestors` and 404 with `no-store`, respectively. Verify two actual Web mounts use different hosts and receive their results. The apex, arbitrary labels and extra subdomain levels must never serve the bootstrap.
