const protections = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), payment=(), usb=()',
  'X-DNS-Prefetch-Control': 'off',
}

const routes = new Map([
  ['/mcp-sandbox', 'no-store, no-transform'],
  ['/v1/mcp-sandbox', 'public, max-age=31536000, immutable, no-transform'],
])

const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

function acceptsHost(url, domain) {
  if (loopback.has(url.hostname)) return true
  if (url.protocol !== 'https:' || url.port) return false
  const [id, ...suffix] = url.hostname.split('.')
  const base = suffix.join('.')
  if (base === 'workers.dev' || base.endsWith('.workers.dev')) {
    return id === 'jaz-widget-sandbox' && suffix.length === 3 && label.test(suffix[0])
  }
  return /^mcp-[a-f0-9]{32}$/.test(id) && base === domain && suffix.length >= 2 && suffix.every(part => label.test(part))
}

function frameAncestors(url, { FRAME_ANCESTORS, SANDBOX_DOMAIN }) {
  if (typeof FRAME_ANCESTORS !== 'string' || !FRAME_ANCESTORS) return "'none'"
  const origins = FRAME_ANCESTORS.trim().split(/\s+/)
  for (const origin of origins) {
    if (!URL.canParse(origin)) return "'none'"
    const parent = new URL(origin)
    if (parent.origin !== origin || parent.origin === url.origin) return "'none'"
    const host = parent.hostname
    if (loopback.has(host)) {
      if (!loopback.has(url.hostname) || !['https:', 'http:'].includes(parent.protocol)) return "'none'"
      continue
    }
    if (parent.protocol !== 'https:' || !host.split('.').every(part => label.test(part))) return "'none'"
    if (SANDBOX_DOMAIN && (host === SANDBOX_DOMAIN || host.endsWith('.' + SANDBOX_DOMAIN))) return "'none'"
  }
  return origins.join(' ')
}

function reject(status) {
  const headers = new Headers(protections)
  headers.set('Cache-Control', 'no-store')
  headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox")
  if (status === 405) headers.set('Allow', 'GET, HEAD')
  return new Response(null, { status, headers })
}

export function sandboxResponse(request, env, bootstrap) {
  const url = new URL(request.url)
  const cache = routes.get(url.pathname)
  if (!cache || url.search || !acceptsHost(url, env.SANDBOX_DOMAIN)) return reject(404)
  if (request.method !== 'GET' && request.method !== 'HEAD') return reject(405)

  // The HTTP policy survives document.write(). Jaz supplies resource-specific
  // fetch directives in the document's first meta element, before the bridge.
  const ancestors = frameAncestors(url, env)
  const policy = [
    'frame-ancestors ' + ancestors,
    'sandbox allow-scripts allow-same-origin',
    "object-src 'none'",
    "form-action 'none'",
  ]
  return new Response(request.method === 'HEAD' ? null : bootstrap, {
    headers: {
      ...protections,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': cache,
      'Content-Security-Policy': policy.join('; '),
    },
  })
}
