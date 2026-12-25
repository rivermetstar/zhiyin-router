import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { makeXService, type XPort, type XSettings, type XPage } from '../server/x.ts'

const base = 'http://127.0.0.1:4280/api/x/'
const valid = { consent: true, index: 0, limit: 1 }
const selected: XPage = {
  rows: [{ id: '9000000000000223231', username: 'test_friend', name: '虚拟好友' }],
  skipped: 0, more: true, source: 'live', cost: 0.01,
}
type Service = ReturnType<typeof makeXService>
async function post(service: Service, action: string, input: unknown, secure = true) {
  const body = JSON.stringify(input)
  return service.endpoint(new Request(base + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)),
      ...(secure ? { 'X-Zhiyin-Action': 'x-import' } : {}) }, body,
  }))
}
function create(overrides: Partial<XPort> = {}, ttl = 120000) {
  const calls: string[] = []
  let current: XSettings | undefined
  let id: string
  let cookie: string
  const service = makeXService({ enabled: true, clientId: 'public-client', ttl,
    factory: async options => {
      current = options
      return {
        async authorize() {
          calls.push('start')
          const url = new URL(options.mode === 'direct' ? 'https://x.com/i/oauth2/authorize' : 'https://mcp.upload-post.com/authorize')
          url.search = new URLSearchParams({ redirect_uri: options.redirect, state: options.state,
            code_challenge_method: 'S256', code_challenge: 'fixture' }).toString()
          return url.href
        },
        async identify() { calls.push('identify'); return [{ index: 0, handle: 'test_owner' }] },
        async read(index, limit) { calls.push('read:' + index + ',' + limit); return selected },
        async close() { calls.push('close'); return true },
        ...overrides,
      }
    },
  })
  async function start(mode = 'uploadpost') {
    const response = await post(service, 'start', { mode, consent: true })
    const data = await response.json()
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.match(response.headers.get('set-cookie')!, /HttpOnly; SameSite=Lax/)
    cookie = response.headers.get('set-cookie')!.split(';')[0]
    id = data.id
    assert.deepEqual(Object.keys(data).sort(), ['id', 'url'])
    assert.notEqual(current!.state, id)
    assert.ok(!data.url.includes(id) && !data.url.includes(cookie.split('=')[1]))
    return id
  }
  const done = (change: { cookie?: string; extra?: string; path?: string; state?: string } = {}) => {
    const { redirect, state } = current!
    const url = (change.path ?? redirect) + '?state=' + (change.state ?? state) + (change.extra ?? '&code=approved')
    return service.endpoint(new Request(url, { headers: { Cookie: change.cookie ?? cookie } }))
  }
  const call = (action: string, body?: object) => post(service, action, { id, ...body })
  const check = async () => (await call('poll')).json()
  return { calls, service, start, done, call, check }
}

test('disabled connectors and missing opt-in reject early, before registration', async () => {
  const disabled = makeXService({ enabled: false })
  assert.deepEqual(await (await disabled.endpoint(new Request(base + 'status'))).json(), { uploadpost: false, direct: false })
  assert.equal((await post(disabled, 'start', { consent: true, mode: 'uploadpost' })).status, 503)
  const { calls, service } = create()
  assert.equal((await post(service, 'start', { consent: true, mode: 'direct' }, false)).status, 403)
  for (const body of [null, {}, { mode: 'uploadpost' }, { consent: true, mode: 'other' }]) {
    assert.equal((await post(service, 'start', body)).status, 403)
  }
  assert.equal((await post(service, 'start', { padding: 'x'.repeat(1000) })).status, 413)
  assert.deepEqual(calls, [])
})

test('login protects exact browser, state, host, port and path. Callback can only be used once', async () => {
  const { start, calls, service, call, check, done } = create()
  await start()
  assert.equal((await post(service, 'start', { mode: 'direct', consent: true })).status, 409)
  assert.equal((await call('read', valid)).status, 403)
  assert.equal((await call('poll', { id: 'wrong' })).status, 410)
  for (const options of [{ cookie: '' }, { cookie: 'zhiyin_x_browser=wrong' }, { state: 'wrong' },
    { extra: '&state=other&code=ok' }, { path: base + 'callback/direct' },
    { path: base.replace('4280', '4270') + 'callback/uploadpost' }]) {
    assert.equal((await done(options)).status, 400)
  }
  assert.deepEqual(await check(), { phase: 'waiting' })
  assert.deepEqual(calls, ['start'])
  const response = await done()
  assert.equal(response.status, 303)
  assert.equal(response.headers.get('location'), '/api/x/done')
  assert.match(response.headers.get('set-cookie')!, /Max-Age=0/)
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal((await done()).status, 400)
  assert.deepEqual(await check(), { phase: 'confirm', accounts: [{ index: 0, handle: 'test_owner' }] })
  for (const wrong of [{}, { ...valid, consent: false }, { ...valid, index: -1 }, { ...valid, index: 1 },
    { ...valid, limit: 0 }, { ...valid, limit: 2 }, { ...valid, limit: 101 }, { ...valid, limit: '1' }]) {
    assert.equal((await call('read', wrong)).status, 403)
  }
  assert.deepEqual(calls, ['start', 'identify'])
  const reading = await call('read', valid)
  assert.equal(reading.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await reading.json(), { page: selected, checkAccess: false })
  assert.equal((await call('read', valid)).status, 410)
  assert.equal((await call('poll')).status, 410)
  assert.deepEqual(calls, ['start', 'identify', 'read:0,1', 'close'])
})

test('callback denial and cancellation never cause a following read, failures are sanitized', async () => {
  const c = create()
  await c.start('direct')
  const response = await c.done({ extra: '&error=access_denied&error_description=personal' })
  assert.equal(response.headers.get('location'), '/api/x/stopped')
  const result = await c.check()
  assert.match(result.error, /取消/)
  assert.doesNotMatch(JSON.stringify(result), /personal/)
  assert.equal((await c.call('poll')).status, 410)
  assert.deepEqual(c.calls, ['start', 'close'])
  await c.start('direct')
  await c.done()
  assert.deepEqual(await (await c.call('cancel')).json(), { checkAccess: false })
  assert.equal((await c.call('read', valid)).status, 410)
  assert.deepEqual(c.calls, ['start', 'close', 'start', 'identify', 'close'])
  const e = create({ identify: async () => { throw Error('private-token') }, close: async () => false })
  await e.start()
  await e.done()
  assert.equal((await e.check()).checkAccess, true)
  assert.doesNotMatch(await (await e.call('poll')).text(), /private-token/)
})

test('parallel clicks issue one page at most. Cancel discards even a late successful result', async () => {
  const page = Promise.withResolvers<XPage>()
  let reads = 0
  const c = create({ read: async () => { reads++; return page.promise } })
  await c.start()
  await c.done()
  const pending = c.call('read', valid)
  await delay(2)
  assert.equal((await c.check()).phase, 'reading')
  assert.equal((await c.call('read', valid)).status, 403)
  await c.call('cancel')
  page.resolve(selected)
  const response = await pending
  assert.equal(response.status, 410)
  assert.doesNotMatch(await response.text(), /test_friend|9000000000/)
  assert.equal(reads, 1)
  assert.deepEqual(c.calls, ['start', 'identify', 'close'])
})

test('expire unused sessions and stop sessions at shutdown without calling read', async () => {
  const c = create({}, 30)
  await c.start()
  await c.done()
  await delay(80)
  assert.equal((await c.call('read', valid)).status, 410)
  assert.deepEqual(c.calls, ['start', 'identify', 'close'])
  await c.start()
  await c.service.stop()
  assert.equal((await c.done()).status, 400)
  assert.deepEqual(c.calls, ['start', 'identify', 'close', 'start', 'close'])
})

test('failed reads burn the one-time authorization, display quota errors and warn if revoke fails', async () => {
  const c = create({ read: async () => { throw Error('budget') }, close: async () => false })
  await c.start()
  await c.done()
  const response = await c.call('read', valid)
  const result = await response.json()
  assert.equal(response.status, 502)
  assert.equal(result.checkAccess, true)
  assert.match(result.error, /额度/)
  assert.equal((await c.call('read', valid)).status, 410)
})

test('guard provider redirects before the browser sees them', async () => {
  const c = create({ authorize: async () => 'https://example.invalid/authorize' })
  const result = await post(c.service, 'start', { consent: true, mode: 'uploadpost' })
  assert.equal(result.status, 503)
  assert.doesNotMatch(await result.text(), /example.invalid/)
  assert.deepEqual(c.calls, ['close'])
})
test('all pages requires an independent opt-in and a hosted login', async () => {
  for (const mode of ['uploadpost', 'direct']) {
    const client = create()
    await client.start(mode)
    await client.done()
    const scope = { ...valid, limit: 'all' }
    for (const input of [scope, { ...scope, confirmAll: false }, { ...scope, confirmAll: 'true' },
      { ...scope, confirmAll: true, consent: false }]) assert.equal((await client.call('read', input)).status, 403)
    assert.deepEqual(client.calls, ['start', 'identify'])
    const response = await client.call('read', { ...scope, confirmAll: true })
    if (mode === 'direct') {
      assert.equal(response.status, 403)
      assert.deepEqual(client.calls, ['start', 'identify'])
      await client.call('cancel')
    } else {
      assert.equal(response.status, 200)
      assert.deepEqual(client.calls, ['start', 'identify', 'read:0,all', 'close'])
    }
  }
})
