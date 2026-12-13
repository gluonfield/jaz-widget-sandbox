import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createSandbox } from '../src/sandbox.js'

const bootstrap = readFileSync(new URL('../src/sandbox.html', import.meta.url), 'utf8')
const worker = createSandbox(bootstrap)
const id = 'mcp-0123456789abcdef0123456789abcdef'
const domain = 'widgets.example.test'
const widget = 'https://' + id + '.' + domain
const single = 'https://jaz-widget-sandbox.example.workers.dev'
const parent = 'https://app.example.org'
const env = { SANDBOX_DOMAIN: domain, FRAME_ANCESTORS: parent }

function serve(url, init, config = env) {
  return worker.fetch(new Request(url, init), config)
}

function checkProtections(headers) {
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff')
  assert.equal(headers.get('Referrer-Policy'), 'no-referrer')
  const permissions = headers.get('Permissions-Policy').split(', ')
  for (const feature of ['camera', 'microphone', 'geolocation', 'clipboard-read', 'display-capture']) {
    assert.ok(permissions.includes(feature + '=()'))
  }
  assert.ok(!permissions.includes('clipboard-write=()'))
  for (const name of ['Set-Cookie', 'Access-Control-Allow-Origin', 'Location', 'X-Frame-Options']) {
    assert.equal(headers.get(name), null)
  }
}

test('GET serves only the bootstrap, with the configured parent and no resource overrides', async () => {
  const headers = { Cookie: 'test=value', Origin: 'https://other.example', Referer: 'https://other.example/' }
  for (const origin of [single, widget]) {
    const res = serve(origin + '/mcp-sandbox', { headers })
    assert.equal(res.status, 200)
    assert.equal(await res.text(), bootstrap)
    checkProtections(res.headers)
    assert.equal(res.headers.get('Content-Type'), 'text/html; charset=utf-8')
    assert.match(res.headers.get('Cache-Control'), /^no-store/)
    assert.equal(res.headers.get('Content-Security-Policy'),
      "frame-ancestors https://app.example.org; sandbox allow-scripts allow-same-origin; object-src 'none'; form-action 'none'")
  }
})

test('v1 is immutable and HEAD returns the GET headers without its body', async () => {
  for (const path of ['/mcp-sandbox', '/v1/mcp-sandbox']) {
    const get = serve(widget + path)
    const head = serve(widget + path, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.deepEqual([...head.headers], [...get.headers])
    assert.equal(head.body, null)
    assert.equal(await get.text(), bootstrap)
    if (path === '/v1/mcp-sandbox') {
      assert.match(get.headers.get('Cache-Control'), /public, max-age=31536000, immutable/)
    }
  }
})

test('the fixed Worker works without a wildcard, which must be explicitly configured', () => {
  const defaults = serve(single + '/mcp-sandbox', {}, {})
  assert.equal(defaults.status, 200)
  assert.match(defaults.headers.get('Content-Security-Policy'), /^frame-ancestors 'none';/)
  assert.equal(serve(widget + '/mcp-sandbox', {}, {}).status, 404)
  for (const invalid of ['*.example.test', 'example..test', ['example.test']]) {
    const config = { ...env, SANDBOX_DOMAIN: invalid }
    assert.equal(serve(single + '/mcp-sandbox', {}, config).status, 404)
    assert.equal(serve(widget + '/mcp-sandbox', {}, config).status, 404)
  }
})

test('rejects wrong origins, extra labels and malformed mount IDs', () => {
  for (const origin of [
    'https://' + domain,
    'https://other.' + domain,
    'https://' + id.slice(0, -1) + '.' + domain,
    'https://' + id.slice(0, -1) + 'g.' + domain,
    'https://' + id + '0.' + domain,
    'https://nested.' + id + '.' + domain,
    widget + '.example.org',
    widget + ':8443',
    widget.replace('https:', 'http:'),
    single.replace('example.', ''),
    single.replace('example.', 'example.extra.'),
    single.replace('jaz-widget-sandbox', 'other'),
    single + '.example.org',
  ]) {
    assert.equal(serve(origin + '/mcp-sandbox').status, 404, origin)
  }
})

test('paths outside the two exact routes, including API and ticket requests, never serve HTML', () => {
  for (const path of [
    '/', '/v1/mcp/apps', '/app-content/index.html', '/api', '/bridge.js',
    '/mcp-sandbox/', '/mcp-sandbox?ticket=test', '/mcp-sandbox%2F',
    '/v1/mcp-sandbox?origin=https://other.example', '/v2/mcp-sandbox',
  ]) {
    const res = serve(widget + path)
    assert.equal(res.status, 404, path)
    assert.equal(res.body, null)
    checkProtections(res.headers)
    assert.equal(res.headers.get('Cache-Control'), 'no-store')
    assert.match(res.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/)
  }
})

test('only GET and HEAD are allowed and API paths stay hidden on POST', () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'OPTIONS', 'DELETE']) {
    const res = serve(single + '/mcp-sandbox', { method })
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('Allow'), 'GET, HEAD')
    assert.equal(res.headers.get('Cache-Control'), 'no-store')
    assert.equal(res.body, null)
    checkProtections(res.headers)
  }
  assert.equal(serve(widget + '/v1/mcp/apps', { method: 'POST' }).status, 404)
})

function ancestors(origin, value) {
  const res = serve(origin + '/mcp-sandbox', {}, { ...env, FRAME_ANCESTORS: value })
  return res.headers.get('Content-Security-Policy').split(';')[0]
}

test('supports exact HTTPS parents including non-default ports, with HTTP confined to loopback', () => {
  const second = 'https://console.example.org:8443'
  assert.equal(ancestors(widget, parent + '  ' + second), 'frame-ancestors ' + parent + ' ' + second)
  const local = 'http://127.0.0.1:8000'
  assert.equal(ancestors('http://127.0.0.1:8787', local), 'frame-ancestors ' + local)
  assert.equal(ancestors(local, local), "frame-ancestors 'none'")
})

test('a missing, malformed or unsafe ancestor invalidates the entire list', () => {
  for (const value of [
    '', undefined, ' ', '*', 'https:', 'https://*.example.org', 'https://localhost',
    'http://127.0.0.1:8000', 'http://app.example.org', parent + '/path', parent + ':443',
    'https://user:@example.org', parent + ';', parent + ' *', parent + ',https://other.example',
    parent + ' https://sibling.' + domain, 'https://' + domain, widget,
    'https://example.test', 'https://intranet', 'https://example..org', ['https://app.example.org'],
  ]) {
    assert.equal(ancestors(widget, value), "frame-ancestors 'none'", String(value))
  }
  assert.equal(ancestors(single, single), "frame-ancestors 'none'")
})
