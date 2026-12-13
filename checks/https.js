import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { request } from 'node:https'
import { test } from 'node:test'
import { createSandbox } from '../src/sandbox.js'

const worker = createSandbox(readFileSync(new URL('../src/sandbox.html', import.meta.url), 'utf8'))
const env = { SANDBOX_DOMAIN: 'widgets.example.test', FRAME_ANCESTORS: 'https://app.example.org' }
const single = 'jaz-widget-sandbox.test.workers.dev'
const mount = 'mcp-0123456789abcdef0123456789abcdef.' + env.SANDBOX_DOMAIN

// Send the production Host header only to Wrangler's self-signed loopback listener.
function localResponse(host, path, method) {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1',
      port: 18789,
      rejectUnauthorized: false,
      signal: AbortSignal.timeout(5000),
      method,
      path,
      headers: { Host: host, 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', Origin: 'https://other.example.org' },
    }, resolve)
    req.on('error', reject)
    req.end()
  })
}

function check(host, path, status, method = 'GET') {
  test(method + ' ' + host + path, async () => {
    const expected = worker.fetch(new Request('https://' + host + path, { method }), env)
    const actual = await localResponse(host, path, method)
    const data = []
    for await (const chunk of actual) data.push(chunk)
    assert.equal(actual.statusCode, status)
    assert.deepEqual(Buffer.concat(data), Buffer.from(await expected.arrayBuffer()))
    for (const [name, value] of expected.headers) assert.equal(actual.headers[name], value, name)
    for (const name of ['set-cookie', 'access-control-allow-origin', 'location', 'x-frame-options']) {
      assert.equal(actual.headers[name], undefined, name)
    }
  })
}

for (const host of [single, mount, 'mcp-' + 'f'.repeat(32) + '.' + env.SANDBOX_DOMAIN]) {
  for (const path of ['/mcp-sandbox', '/v1/mcp-sandbox']) {
    check(host, path, 200)
    check(host, path, 200, 'HEAD')
  }
}

for (const path of [
  '/', '/api', '/mcp-sandbox/', '/mcp-sandbox?ticket=test', '/v1/mcp/apps',
  '/app-content/index.html', '/bridge.js', '/mcp-sandbox%2F', '/v2/mcp-sandbox',
]) check(mount, path, 404)

for (const method of ['POST', 'OPTIONS', 'DELETE', 'PUT']) check(single, '/mcp-sandbox', 405, method)

for (const host of [
  mount + '.example.org', env.SANDBOX_DOMAIN, 'nested.' + mount, 'mcp-0.' + env.SANDBOX_DOMAIN,
  'app.example.org', 'other.test.workers.dev', 'other.' + single,
]) check(host, '/mcp-sandbox', 404)
