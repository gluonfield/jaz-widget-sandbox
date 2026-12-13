import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const html = readFileSync(new URL('../src/sandbox.html', import.meta.url), 'utf8')

test('the immutable v1 bytes match Jaz protocol/mcpapp/sandbox.html at 324d59388', () => {
  const digest = createHash('sha256').update(html).digest('hex')
  assert.equal(digest, 'ebd03f5f6111969eb84ac8624877f8775409b36913f9263d967d74ca21b8fc33')
})

function loadBootstrap(topLevel = false) {
  const events = new EventTarget()
  const messages = []
  const writes = []
  const parent = {
    postMessage(value, target) {
      messages.push([structuredClone(value), target])
    },
  }
  const document = {
    open: () => writes.push('open'),
    write: html => writes.push(html),
    close: () => writes.push('close'),
  }
  const [, script] = html.match(/<script>([\s\S]+)<\/script>/)
  runInNewContext(script, {
    parent,
    window: topLevel ? parent : {},
    document,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  })
  function send(data, source = parent) {
    const event = new Event('message')
    events.dispatchEvent(Object.assign(event, { source, data }))
  }
  return { messages, writes, send }
}

test('signals readiness and mounts the first valid parent document exactly once, unmodified', () => {
  const { messages, writes, send } = loadBootstrap()
  assert.deepEqual(messages, [[{ type: 'jaz:sandbox-ready' }, '*']])
  send({ documentHTML: 'sibling' }, {})
  send(null)
  send({ documentHTML: 1 })
  send({ jsonrpc: '2.0', method: 'ui/initialize' })
  assert.deepEqual(writes, [])
  const documentHTML = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><script data-skybridge></script>'
  send({ documentHTML })
  send({ documentHTML: 'replacement' })
  assert.deepEqual(writes, ['open', documentHTML, 'close'])
})

test('a top-level navigation cannot mount a document', () => {
  const { writes, send } = loadBootstrap(true)
  send({ documentHTML: 'unexpected' })
  assert.deepEqual(writes, [])
})
