import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { makePhoneService } from '../server/duoshan.ts'
import type { PhoneHost, BridgeEvent } from '../server/phone-host.ts'
import { addNotice, notice, type Notice } from '../src/core/notifications.ts'
import { enqueue, parseShortcut, planIdea, type QueuedIdea } from '../src/core/inbox.ts'
import { createState, ideas } from '../src/data/demo.ts'

test('only explicit public short text is accepted via URL, with no silent truncation, replay, or queue eviction', () => {
  const idea = ideas[0][0]
  assert.equal(parseShortcut('#inbox'), undefined)
  assert.equal(parseShortcut('#share=' + encodeURIComponent(idea)), idea)
  for (const bad of ['', '%E0%A4%A', '验证码', 'https://example.invalid?token=testing',
    'javascript:alert(123)', 'a'.repeat(3001), '发送给所有人']) {
    assert.throws(() => parseShortcut('#share=' + bad), /非敏感/)
  }
  let queue: QueuedIdea[] = []
  assert.throws(() => enqueue(queue, ' '.repeat(5)), /输入/)
  for (let i = 0; i < 12; i++) queue = enqueue(queue, idea + i)
  assert.equal(queue[0].text, idea + 11)
  assert.throws(() => enqueue(queue, ' ' + idea + '1 '), /已在/)
  assert.throws(() => enqueue(queue, idea), /12/)
  assert.equal(queue.length, 12)
})
test('my ideas produce review-only results, honor pause and recommendation mode, and never write dispatch history', async () => {
  const s = createState()
  s.mode = '授权自动'
  const original = structuredClone(s)
  const result = await planIdea(ideas[0][0], s)
  assert.equal(s.contacts.find(c => c.id === result.matches[0].contactId)?.name, '林知夏')
  assert.ok(result.matches.length <= 3 && result.matches.every(m => !m.autoEligible && !!m.draft))
  assert.deepEqual(s, original)
  s.mode = '仅推荐'
  assert.equal((await planIdea(ideas[0][0], s)).matches[0].draft, '')
  s.paused = true
  await assert.rejects(planIdea(ideas[0][0], s), /暂停/)
  assert.deepEqual((await planIdea(ideas[0][0], createState('personal'))).matches, [])
})

test('inbound messages stay in short, local summaries, hiding credentials, links and unavailable previews', () => {
  for (const message of ['验证码 123456', 'hello ９９９９', '已登录', 'token', '银行卡', '我住在湖边',
    '支付', '请保密', 'https://example.invalid/?access_token=test', '通知', '新消息', '通知没有可用预览', '']) {
    const card = notice('测试名', message)
    assert.equal(card.group, '已隐藏', message)
    assert.equal(card.sender, '多闪')
    assert.doesNotMatch(JSON.stringify(card), /测试名|123456|access_token|example\.invalid/)
  }
  const link = notice('小林', '分享了 https://example.invalid/something')
  assert.equal(link.group, '分享内容')
  assert.ok(!link.summary.includes('example.invalid'))
  assert.equal(notice('小林', '周末来吗？').group, '约时间')
  assert.equal(notice('小林', '看过吗？').group, '待回复')
  const long = notice('\u202e' + '人'.repeat(60), '你好'.repeat(200))
  assert.equal(long.sender.length, 30)
  assert.equal(long.summary.length, 120)
  let items: Notice[] = []
  for (let i = 0; i < 36; i++) items = addNotice(items, notice('测试', '问题' + i))
  assert.equal(items.length, 30)
  assert.equal(addNotice(items, { ...items[0], id: crypto.randomUUID() })[0].id, items[0].id)
  assert.equal(addNotice(items, { ...link, time: Date.now() + 16 * 60_000 }).length, 1)
})

function phone(ttl = 80_000, overrides: Partial<PhoneHost> = {}) {
  const calls: string[] = []
  let receive = (_e: BridgeEvent) => {}
  const host: PhoneHost = {
    supported: true,
    async check() { calls.push('check'); return true },
    async list() { calls.push('list'); return [{ name: '虚拟手机', id: 'secret-device' }] },
    async open(device, callback) {
      assert.equal(device.id, 'secret-device')
      calls.push('open')
      receive = callback
      return () => { calls.push('close') }
    },
    async stop() { calls.push('exit') },
    ...overrides,
  }
  const service = makePhoneService(host, true, ttl)
  const root = 'http://127.0.0.1:4280/api/duoshan/'
  async function post(action: string, value: unknown, secure = true) {
    const body = JSON.stringify(value)
    const result = await service.endpoint(new Request(root + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)),
        ...(secure ? { 'X-Zhiyin-Action': 'phone-preview' } : {}) }, body,
    }))
    assert.equal(result.headers.get('cache-control'), 'no-store')
    const data = await result.json()
    assert.doesNotMatch(JSON.stringify(data), /secret-device|secret-error/)
    return { status: result.status, ...data }
  }
  const status = async () => (await service.endpoint(new Request(root + 'status'))).json()
  return { status, service, calls, post, emit: (e: BridgeEvent) => receive(e) }
}
const permission = { consent: true, source: 'duoshan', index: 0 }
const preview = { kind: 'duoshan' as const, title: '小林', text: '今晚去吃饭吗？' }

test('a status check or adapter probe cannot enumerate devices. Opening requires a fresh selection, source and second consent', async () => {
  const p = phone()
  assert.deepEqual(await p.status(), { windows: true })
  assert.deepEqual(p.calls, [])
  assert.equal((await p.post('check', {})).available, true)
  assert.equal((await p.post('list', { consent: true }, false)).status, 403)
  assert.equal((await p.post('list', { consent: 'true' })).status, 403)
  assert.deepEqual(p.calls, ['check'])
  const { id, devices } = await p.post('list', { consent: true })
  assert.deepEqual(devices, [{ index: 0, name: '虚拟手机' }])
  assert.equal((await p.post('list', { consent: true })).status, 409)
  for (const bad of [{ source: 'other' }, { index: '0' }, { index: 1 }, { index: -1 }, { consent: false }]) {
    assert.equal((await p.post('open', { id, ...permission, ...bad })).status, 403)
  }
  assert.equal((await p.post('open', { id: 'wrong', ...permission })).status, 410)
  assert.deepEqual(p.calls, ['check', 'list'])
  assert.equal((await p.post('open', { id, ...permission })).phase, 'connecting')
  assert.equal((await p.post('open', { id, ...permission })).status, 403)
  p.emit(preview)
  p.emit({ kind: 'listening' })
  assert.deepEqual((await p.post('poll', { id })).items, [])
  p.emit(preview); p.emit(preview)
  p.emit({ ...preview, text: '验证码 123456' })
  const { items } = await p.post('poll', { id })
  assert.deepEqual(items.map((r: Notice) => r.group), ['已隐藏', '约时间'])
  assert.doesNotMatch(JSON.stringify(items), /123456/)
  assert.deepEqual((await p.post('clear', { id })).items, [])
  p.emit(preview)
  assert.equal((await p.post('stop', { id })).stopped, true)
  p.emit(preview)
  assert.equal((await p.post('poll', { id })).status, 410)
  assert.deepEqual(p.calls, ['check', 'list', 'open', 'close'])
})

test('lost connection, expired heartbeat and shutdown close once and leave no readable previews', async () => {
  for (const end of ['disconnect', 'expire', 'shutdown']) {
    const p = phone(end === 'expire' ? 45 : 5000)
    const { id } = await p.post('list', { consent: true })
    await p.post('open', { id, ...permission })
    p.emit({ kind: 'listening' }); p.emit(preview)
    if (end === 'disconnect') {
      p.emit({ kind: 'disconnected' })
      const data = await p.post('poll', { id })
      assert.equal(data.status, 503)
      assert.equal(data.items, undefined)
    } else if (end === 'expire') await delay(110)
    else await p.service.stop()
    assert.equal((await p.post('poll', { id })).status, 410)
    assert.equal(p.calls.filter(c => c === 'close').length, 1)
  }
  const off = phone(100, { supported: false })
  assert.equal((await off.post('list', { consent: true })).status, 503)
  assert.deepEqual(off.calls, [])
  const bad = phone(100, { async list() { throw Error('secret-error') } })
  assert.equal((await bad.post('list', { consent: true })).status, 503)
})
test('cancellation while Windows is connecting closes late resources without accepting notifications', async () => {
  const opening = Promise.withResolvers<() => void>()
  let count = 0
  const p = phone(3000, { open: () => opening.promise })
  const { id } = await p.post('list', { consent: true })
  const late = p.post('open', { id, ...permission })
  await delay(3)
  await p.post('stop', { id })
  opening.resolve(() => count++)
  await late
  assert.equal(count, 1)
  assert.equal((await p.post('poll', { id })).status, 410)
})
