import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { makeTelegramService, parseCredentials, type TelegramPort } from '../server/telegram.ts'
import type { TelegramRow } from '../src/platforms/telegram-import.ts'

const key = { apiId: 1, apiHash: 'a'.repeat(32) }
type Service = ReturnType<typeof makeTelegramService>
function endpoint(service: Service, action: string, input: unknown = {}, headers = true) {
  const body = JSON.stringify(input)
  return service.endpoint(new Request('http://127.0.0.1/api/telegram/' + action, action === 'status' ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)),
      ...(headers ? { 'X-Zhiyin-Action': 'telegram-import' } : {}) }, body,
  }))
}
function client(overrides: Partial<TelegramPort> = {}, ttl = 120000) {
  const calls: string[] = []
  const login = Promise.withResolvers<string>()
  const port: TelegramPort = {
    async login(signal, update) {
      calls.push('login')
      update({ phase: 'qr', image: 'data:image/gif;base64,FIXTURE', expires: Date.now() + 19000 })
      signal.addEventListener('abort', () => login.reject(Error('cancelled')))
      return login.promise
    },
    async contacts() { calls.push('read'); return [{ user_id: 1, first_name: '测试', username: 'test_name' }] },
    async logout() { calls.push('logout') },
    async destroy() { calls.push('destroy') },
    ...overrides,
  }
  const service = makeTelegramService(async () => key, async () => port, ttl)
  const call = (action: string, data?: unknown) => endpoint(service, action, data)
  const start = async () => (await (await call('start', { consent: true })).json()).id as string
  async function confirm(id: string) {
    login.resolve('账号尾号 1234')
    await delay(1)
    assert.equal((await (await call('poll', { id })).json()).phase, 'confirm')
  }
  return { calls, service, start, login, confirm, call }
}

test('operator configuration is optional, validated and never returned to the browser', async () => {
  assert.deepEqual(parseCredentials('1', key.apiHash), key)
  for (const id of [-1, 0, 'abc', '2.0', '1e5', 2147483648]) assert.equal(parseCredentials(id, key.apiHash), undefined)
  assert.equal(parseCredentials(1, 'short'), undefined)
  const disabled = makeTelegramService(async () => undefined)
  assert.deepEqual(await (await endpoint(disabled, 'status')).json(), { available: false })
  assert.equal((await endpoint(disabled, 'start', { consent: true })).status, 503)
  const { call, service, calls } = client()
  assert.deepEqual(await (await call('status')).json(), { available: true })
  assert.equal((await endpoint(service, 'start', { consent: true }, false)).status, 403)
  assert.equal((await call('start', { consent: false })).status, 403)
  assert.equal((await call('start', { bytes: 'x'.repeat(1000) })).status, 413)
  assert.deepEqual(calls, [])
})

test('login QR is ephemeral, one client at a time, separate consent, exactly one read followed by logout', async () => {
  const { calls, start, call, confirm } = client()
  const id = await start()
  assert.match(id, /^[\w-]{43}$/)
  assert.equal((await call('start', { consent: true })).status, 409)
  assert.equal((await call('poll', { id: 'foreign' })).status, 410)
  assert.equal((await call('read', { id, consent: true })).status, 403)
  const qr = await call('poll', { id })
  assert.equal(qr.headers.get('cache-control'), 'no-store')
  assert.equal((await qr.json()).phase, 'qr')
  await confirm(id)
  assert.equal((await call('read', { id })).status, 403)
  assert.equal((await call('send', { id, consent: true })).status, 404)
  assert.deepEqual(calls, ['login'])
  const [yes, no] = await Promise.all([call('read', { id, consent: true }), call('read', { id, consent: true })])
  assert.equal(yes.status, 200)
  assert.equal((await yes.json()).rows.length, 1)
  assert.ok([403, 410].includes(no.status))
  assert.deepEqual(calls, ['login', 'read', 'logout', 'destroy'])
  assert.equal((await call('read', { id, consent: true })).status, 410)
})

test('cancel and expiry discard QR and confirmed logins without reading any contacts', async () => {
  for (const stage of ['qr', 'confirm', 'timeout', 'shutdown']) {
    const { call, calls, service, start, confirm } = client({}, 50)
    const id = await start()
    if (stage !== 'qr') await confirm(id)
    if (stage === 'timeout') await delay(110)
    else if (stage === 'shutdown') await service.stop()
    else assert.equal((await call('cancel', { id })).status, 200)
    assert.deepEqual(calls, ['login', 'logout', 'destroy'])
    assert.equal((await call('poll', { id })).status, 410)
  }
})

test('in-flight cancellation never returns rows or exposes a stale QR', async () => {
  const gate = Promise.withResolvers<TelegramRow[]>()
  const { calls, call, start, confirm } = client({ contacts: () => gate.promise })
  const id = await start()
  await confirm(id)
  const pending = call('read', { id, consent: true })
  await delay(1)
  await call('cancel', { id })
  gate.resolve([{ first_name: 'never delivered' }])
  const result = await pending
  assert.equal(result.status, 410)
  assert.doesNotMatch(await result.text(), /never delivered/)
  assert.deepEqual(calls, ['login', 'logout', 'destroy'])
})

test('2FA and upstream failures reveal neither login URLs nor secrets, logout failures prompt device review', async () => {
  const broken = Error('not-for-browser')
  const { calls, call, start, login } = client()
  const id = await start()
  login.reject(Object.assign(broken, { text: 'SESSION_PASSWORD_NEEDED' }))
  await delay(2)
  const failure = await (await call('poll', { id })).text()
  assert.match(failure, /两步验证/)
  assert.doesNotMatch(failure, /SESSION_PASSWORD_NEEDED|not-for-browser|FIXTURE/)
  assert.deepEqual(calls, ['login', 'logout', 'destroy'])
  const other = client({ async logout() { throw broken }, async contacts() { throw broken } })
  const id2 = await other.start()
  await other.confirm(id2)
  const read = await other.call('read', { id: id2, consent: true })
  assert.equal(read.status, 502)
  const data = await read.json()
  assert.equal(data.checkDevices, true)
  assert.doesNotMatch(JSON.stringify(data), /not-for-browser/)
  assert.deepEqual(other.calls, ['login', 'destroy'])
})
