import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// Exercise the actual install listener with synthetic public assets. No network,
// no browser profile or user archive is involved.
const worker = readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8')
const scope = 'https://example.test/app/'
const assets = ['index.html', 'assets/ui.js', 'models/local.onnx']

function installing(failures: number, error: Error) {
  const requests: Request[] = []
  const removed: string[] = []
  const delays: number[] = []
  let install!: (event: { waitUntil(promise: Promise<void>): void }) => void
  const cache = {
    async add(request: Request) {
      requests.push(request)
      if (request.url.endsWith('ui.js') && failures-- > 0) throw error
    },
  }
  runInNewContext(worker, {
    URL, Request, __ASSETS__: assets,
    self: {
      registration: { scope },
      addEventListener(type: string, callback: typeof install) {
        if (type === 'install') install = callback
      },
    },
    caches: {
      open: async () => cache,
      delete: async (name: string) => removed.push(name),
    },
    setTimeout(done: () => void, delay: number) { delays.push(delay); done() },
  })
  let finished!: Promise<void>
  install({ waitUntil(promise) { finished = promise } })
  return { requests, removed, delays, finished }
}

test('offline installation retries only a broken static file, with no credentials or redirects', async () => {
  const result = installing(1, new TypeError('connection lost'))
  await result.finished
  assert.deepEqual(result.requests.map(r => r.url), [scope, scope + 'assets/ui.js', scope + 'models/local.onnx', scope + 'assets/ui.js'])
  for (const request of result.requests) {
    assert.equal(request.method, 'GET')
    assert.equal(request.credentials, 'omit')
    assert.equal(request.redirect, 'error')
  }
  assert.equal(result.requests.at(-1)?.cache, 'no-cache')
  assert.deepEqual(result.delays, [400])
  assert.deepEqual(result.removed, [])
})

test('a failed install is bounded and removes only its new cache, with no quota retries', async () => {
  for (const [error, count] of [[new TypeError('disconnected'), 3], [new DOMException('', 'QuotaExceededError'), 1]] as const) {
    const result = installing(4, error)
    await assert.rejects(result.finished, e => e === error)
    assert.equal(result.requests.filter(r => r.url.endsWith('ui.js')).length, count)
    assert.deepEqual(result.removed, ['zhiyin-static//app/:__VERSION__'])
  }
})
