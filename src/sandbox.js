const protections = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), payment=(), usb=()',
  'X-DNS-Prefetch-Control': 'off',
}

const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

function isDomain(host) {
  return host.length <= 253 && host.includes('.') && host.split('.').every(part => label.test(part))
}

function acceptsHost({ protocol, hostname, port }, domain) {
  if (domain && (typeof domain !== 'string' || !isDomain(domain))) return false
  if (loopback.has(hostname)) return protocol === 'http:' || protocol === 'https:'
  if (protocol !== 'https:' || port || hostname.length > 253) return false
  if (hostname.endsWith('.workers.dev')) {
    const single = /^jaz-widget-sandbox\.([^.]+)\.workers\.dev$/.exec(hostname)
    return single !== null && label.test(single[1])
  }
  const mount = /^mcp-[a-f0-9]{32}\.(.+)$/.exec(hostname)
  return mount !== null && mount[1] === domain
}

function acceptsParent(origin, url, domain) {
  const parent = URL.parse(origin)
  if (!parent || parent.origin !== origin || parent.origin === url.origin) return false
  const { hostname, protocol } = parent
  if (loopback.has(hostname)) return loopback.has(url.hostname) && (protocol === 'http:' || protocol === 'https:')
  if (protocol !== 'https:' || !isDomain(hostname)) return false
  if (!domain) return true
  return hostname !== domain && !hostname.endsWith('.' + domain) && !domain.endsWith('.' + hostname)
}

function policy(url, { FRAME_ANCESTORS, SANDBOX_DOMAIN }) {
  const parents = typeof FRAME_ANCESTORS === 'string' ? FRAME_ANCESTORS.trim().split(/\s+/) : []
  const allowed = parents.length && parents.every(origin => acceptsParent(origin, url, SANDBOX_DOMAIN))

  // HTTP CSP survives document.write(). The mounted document sets its own
  // resource-specific fetch directives before executing the Jaz bridge.
  return [
    'frame-ancestors ' + (allowed ? parents.join(' ') : "'none'"),
    'sandbox allow-scripts allow-same-origin',
    "object-src 'none'",
    "form-action 'none'",
  ].join('; ')
}

function reject(status) {
  const headers = new Headers(protections)
  headers.set('Cache-Control', 'no-store')
  headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox")
  if (status === 405) headers.set('Allow', 'GET, HEAD')
  return new Response(null, { status, headers })
}

export function createSandbox(v1) {
  const routes = new Map([
    ['/mcp-sandbox', { html: v1, cache: 'no-store, no-transform' }],
    ['/v1/mcp-sandbox', { html: v1, cache: 'public, max-age=31536000, immutable, no-transform' }],
  ])

  return {
    fetch(request, env) {
      const url = new URL(request.url)
      const route = routes.get(url.pathname)
      if (!route || url.search || !acceptsHost(url, env.SANDBOX_DOMAIN)) return reject(404)
      if (request.method !== 'GET' && request.method !== 'HEAD') return reject(405)

      return new Response(request.method === 'HEAD' ? null : route.html, {
        headers: {
          ...protections,
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': route.cache,
          'Content-Security-Policy': policy(url, env),
        },
      })
    },
  }
}
