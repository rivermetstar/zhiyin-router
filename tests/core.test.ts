import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, detectRisks } from '../src/core/analyze.ts'
import { dispatch, feedback, log } from '../src/core/actions.ts'
import { blankContact, merge, readImport, saveContact } from '../src/core/contacts.ts'
import { applyReview, reviewInput } from '../src/core/cloud.ts'
import { learned } from '../src/core/learn.ts'
import { rank } from '../src/core/rank.ts'
import { autoAllowed, decide, eligibility } from '../src/core/policy.ts'
import { adapters, prepareHandoff } from '../src/platforms/adapters.ts'
import { createState, ideas } from '../src/data/demo.ts'
import { DAY, type Contact, type Grant, type State } from '../src/core/types.ts'
import { deepseek, reviewEndpoint } from '../server/review.ts'

const clock = () => Date.now()
const content = ideas[0][0]
const input = (state: State, text = content) => analyze({ text }, state.salt, state.contacts.flatMap(c => c.interests.map(i => i.label)))
async function setup(text = content) {
  const state = createState()
  const a = await input(state, text)
  const data = await rank(a, state)
  const m = data.matches[0]
  const person = state.contacts.find(c => c.id === m.contactId)!
  return { state, a, data, m, person }
}
function grant(c: Contact): Grant {
  return { contactId: c.id, platform: c.preferred, topics: ['认知科学', 'AI 与人'],
    maxWeekly: 1, account: c.channels[0].account, expiresAt: clock() + DAY }
}

test('topic + intent distinguish AI cognition from software engineering', async () => {
  const { data, a } = await setup()
  assert.deepEqual(data.matches.map(m => m.contactId), ['demo-0', 'demo-1'])
  assert.equal(a.intent, '讨论')
  assert.equal(a.emotion, '好奇')
  assert.ok(data.matches.every(x => x.reason && x.score >= 60 && x.draft.includes(content)))
  assert.notEqual(data.matches[0].draft, data.matches[1].draft)
  assert.equal((await setup('开源推理加速，如何降低显存？')).m.contactId, 'demo-5')
})
test('realistic no-match, opaque links and invalid content abstain', async () => {
  const s = createState()
  for (const text of ['https://t.co/Ab12', 'https://youtu.be/QvNq4', '高维拓扑和代数几何', '你好呀', '😔']) {
    assert.equal((await rank(await input(s, text), s)).matches.length, 0)
  }
  await assert.rejects(input(s, '   '))
  await assert.rejects(input(s, 'a'.repeat(3001)))
})
test('top three at most, one recommendation per unified identity', async () => {
  const s = createState()
  s.contacts = s.contacts.map(p => ({ ...p, interests: [{ label: '摄影', level: '长期' }] }))
  const data = await rank(await input(s, ideas[0][2]), s)
  assert.equal(data.matches.length, 3)
  assert.equal(new Set(data.matches.map(m => m.contactId)).size, 3)
})
test('custom interests and temporary expiry are respected', async () => {
  const s = createState()
  s.contacts = [s.contacts[0]]
  s.contacts[0].interests = [{ label: '水下机器人', level: '长期' }]
  assert.equal((await rank(await input(s, '去看水下机器人吧'), s)).matches.length, 1)
  s.contacts[0].interests[0].level = '近期'
  s.contacts[0].interests[0].until = clock() - 3
  assert.equal((await rank(await input(s, '去看水下机器人吧'), s)).matches.length, 0)
})
test('semantic recall is selective and degrades safely when the model fails', async () => {
  const s = createState()
  const a = await input(s, '一张黑白的旧街小巷里有些许温度')
  const embed = async (texts: string[]) => texts.map((_, i) => new Float32Array([i === 0 ? 1 : i === 4 ? .71 : .32]))
  const v = await rank(a, s, { embed })
  assert.equal(v.matches.length, 1)
  assert.equal(v.matches[0].contactId, 'demo-3')
  assert.ok(v.matches[0].semanticOnly)
  const fallback = await rank(a, s, { embed: async () => { throw Error('offline') } })
  assert.equal(fallback.model, '本地规则')
  assert.equal(fallback.matches.length, 0)
})
test('low confidence, new relationship and edited sensitive drafts must be reviewed', async () => {
  const { state, a, m, person } = await setup()
  const check = () => decide(state, a, m, m.draft, m.platform, clock(), 'confirmed')
  person.familiar = false
  assert.equal(check().kind, 'blocked')
  person.familiar = true
  const draft = m.draft + ' 验证码 123456'
  assert.equal(decide(state, a, m, draft, m.platform, clock(), 'confirmed').kind, 'blocked')
  assert.equal(decide(state, a, m, draft, m.platform, clock(), 'reviewed').kind, 'allowed')
  m.score = 68
  assert.equal(check().kind, 'blocked')
  m.score = 59
  assert.equal(decide(state, a, m, draft, m.platform, clock(), 'reviewed').kind, 'blocked')
  assert.ok(detectRisks('内部资料：可联系 me@test.example').length >= 2)
  assert.ok(detectRisks('https://x.example/path?token=abcdef').length)
})
test('consent revocation, per-channel disable, fallback and global pause are enforced at dispatch', async () => {
  const { state, a, m, person } = await setup()
  const send = () => dispatch(state, a, m, m.platform, m.draft, 'reviewed')
  person.allowed = false
  assert.throws(send, /未授权/)
  person.allowed = true
  person.channels[0].enabled = false
  assert.throws(send, /渠道/)
  assert.equal((await rank(a, state)).matches[0].platform, 'WhatsApp')
  state.paused = true
  assert.throws(send, /暂停/)
  assert.equal((await rank(a, state)).matches.length, 0)
  assert.equal(state.events.length, 0)
})
test('recommendation mode never prepares or dispatches a message', async () => {
  const { state, a, m } = await setup()
  state.mode = '仅推荐'
  assert.ok((await rank(a, state)).matches.every(x => x.draft === ''))
  assert.throws(() => dispatch(state, a, m, m.platform, m.draft, 'confirmed'), /仅推荐/)
})
test('canonical URLs dedupe per person across platforms without dropping content IDs', async () => {
  const { state, a, m, person } = await setup('思考与提问 https://site.test/a?b=1&utm_content=test&id=8#head')
  dispatch(state, a, m, m.platform, m.draft, 'reviewed')
  const copy = await input(state, '另一个标题 https://site.test/a?id=8&b=1#hi')
  assert.match(eligibility(state, person, copy, clock(), 'WhatsApp'), /相同/)
  assert.equal(eligibility(state, person, await input(state, 'https://site.test/a?id=9&b=1'), clock()), '')
  assert.ok(!JSON.stringify(state.events).includes('site.test'))
  assert.equal(eligibility(state, person, copy, clock() + 31 * DAY), '')
})
test('weekly limits survive channel switches. A confirmed non-send releases the slot', async () => {
  const { state, a, m, person } = await setup()
  person.weeklyLimit = 1
  dispatch(state, a, m, m.platform, m.draft, 'reviewed')
  const next = await input(state, '人类思维会受到怎样的影响？')
  assert.match(eligibility(state, person, next, clock(), 'WhatsApp'), /频率/)
  assert.equal(eligibility(state, person, next, clock() + 8 * DAY), '')
  state.events[0].delivery = '没有发送'
  assert.equal(eligibility(state, person, a, clock()), '')
})
test('a grant binds person, platform, account, all topics, expiry, weekly cap, and sandbox', async () => {
  const { state, a, m, person } = await setup()
  m.score = 95
  state.mode = '授权自动'
  state.grants.push(grant(person))
  const allowed = () => autoAllowed(state, person, a, m, clock())
  assert.equal(allowed(), true)
  for (const change of [{ topics: [a.topics[0]] }, { account: 'different' }, { contactId: 'other' },
    { platform: 'X' as const }, { maxWeekly: 0 }, { expiresAt: clock() - 10 }]) {
    state.grants = [{ ...grant(person), ...change }]
    assert.equal(allowed(), false)
  }
  state.grants = [grant(person)]
  state.scope = 'personal'
  assert.equal(allowed(), false)
  state.scope = 'demo'
  assert.equal(autoAllowed(state, person, { ...a, risks: ['敏感'] }, m, clock()), false)
  assert.equal(autoAllowed(state, person, { ...a, links: ['https://a.example'] }, m, clock()), false)
  assert.equal(dispatch(state, a, m, m.platform, m.draft, 'auto').kind, 'simulation')
  assert.equal(allowed(), false)
})
test('no reply is neutral. Decisions and explicit responses decay and apply only to related interests', async () => {
  const { state, a, m } = await setup()
  const read = () => learned(state.events, m.contactId, a.topics, clock())
  feedback(state, 'declined', a, m)
  assert.equal(read(), 0)
  feedback(state, 'rejected', a, m)
  assert.ok(read() < 0)
  assert.equal(learned(state.events, m.contactId, ['摄影'], clock()), 0)
  feedback(state, 'corrected', a, m)
  assert.ok(read() > 0)
  dispatch(state, a, m, m.platform, m.draft, 'reviewed')
  const pre = read()
  state.events[0].response = '未回复'
  assert.equal(read(), pre)
  state.events[0].response = '聊得很深入'
  assert.ok(read() > pre)
  assert.ok(learned(state.events, m.contactId, a.topics, clock() + 90 * DAY) < read())
})
test('merging requires explicit distinct accounts and preserves conservative controls and history', async () => {
  const { state, a, m, person } = await setup()
  const other: Contact = { ...blankContact(), name: '另一个身份', weeklyLimit: 1, interests: [{ label: '摄影', level: '长期' }],
    channels: [{ platform: '微信', enabled: false, account: '虚拟测试' }] }
  saveContact(state, other)
  log(state, 'accepted', { contactId: other.id, fingerprints: a.fingerprints })
  state.grants = [grant(person)]
  merge(state, m.contactId, other.id)
  const target = state.contacts.find(c => c.id === m.contactId)!
  assert.equal(target.allowed, false)
  assert.equal(target.weeklyLimit, 1)
  assert.equal(target.channels.length, 3)
  assert.equal(state.events[0].contactId, m.contactId)
  assert.equal(state.grants.length, 0)
  assert.throws(() => merge(state, target.id, 'demo-1'), /同平台/)
  assert.throws(() => saveContact(state, { ...other, id: 'clone' }), /已属于/)
})
test('allowlisted import never grants permission or accepts raw history', () => {
  const s = createState('personal')
  const item = { name: '测试', interests: '星空', accounts: { WhatsApp: '+1 (202) 555-0198' }, allowed: true, familiar: true }
  const [p] = readImport(JSON.stringify([item]), s)
  assert.ok(!p.allowed && !p.familiar && !p.channels[0].enabled)
  assert.equal(p.channels[0].account, '+12025550198')
  assert.throws(() => readImport(JSON.stringify([item, item]), s), /已属于/)
  assert.throws(() => readImport(JSON.stringify([{ ...item, messages: [] }]), s))
})
test('official handoff encodes Unicode and reserved characters, never includes sensitive text or fabricated IDs', () => {
  const draft = '这张照片好美&你呢？ + #demo'
  for (const [platform, account, url] of [
    ['WhatsApp', '+12025550120', 'https://wa.me/12025550120'],
    ['Telegram', 'test_user', 'https://t.me/test_user'],
    ['X', '98000000000000001', 'https://x.com/messages/compose?recipient_id=98000000000000001'],
  ] as const) {
    const ch = { platform, account, enabled: true }
    const p = prepareHandoff('personal', ch, draft, false, true)
    assert.ok(p.url?.startsWith(url))
    assert.equal(new URL(p.url!).searchParams.get('text'), platform === 'X' ? null : draft)
    assert.equal(prepareHandoff('personal', ch, draft, true, true).url, url)
    assert.equal(prepareHandoff('personal', ch, '好'.repeat(300), false, true).prefilled, false)
    assert.equal(prepareHandoff('demo', ch, draft, false, true).url, undefined)
  }
  assert.equal(adapters.X.normalize('@name'), '@name')
  assert.ok(!adapters.X.normalize('https://x.com/intent/tweet'))
  assert.ok(!adapters.Telegram.normalize('share'))
  assert.ok(!adapters.Telegram.normalize('user?text=attack'))
  assert.ok(!adapters.WhatsApp.normalize('1123;extra'))
  for (const platform of ['抖音', '微信'] as const) {
    const p = prepareHandoff('personal', { platform, account: '示例', enabled: true }, draft, false, true)
    assert.equal(p.kind, 'manual')
    assert.equal(p.url, undefined)
  }
})
test('remote review receives no account IDs, URL or name and can only reorder original candidates', async () => {
  const { state, data, person } = await setup('林知夏说 AI 时代还需要提问吗？https://example.org/a')
  const r = reviewInput(data, state)
  assert.ok(!JSON.stringify(r).includes(person.name))
  assert.ok(!JSON.stringify(r).includes(person.channels[0].account))
  assert.ok(!JSON.stringify(r).includes('https://'))
  const fake = { focus: '提问', ranking: r.candidates.map((_, index) => ({ index, reason: '关注提问能力。', opener: '想和你讨论一下。' })) }
  const response = await deepseek(r, 'synthetic', async () => Response.json({ choices: [{ message: { content: JSON.stringify(fake) } }] }))
  const revised = applyReview(data, state, response, 'DeepSeek')
  assert.ok(revised.matches.every(m => !m.autoEligible && data.matches.some(x => x.contactId === m.contactId)))
  fake.ranking[0].index = 9999
  assert.throws(() => applyReview(data, state, fake, 'DeepSeek'))
  data.analysis.risks = ['敏感']
  assert.throws(() => reviewInput(data, state))
  assert.equal((await reviewEndpoint(new Request('https://example.org/api/review'), 'unused')).status, 403)
})
test('rejected content stays suppressed for that friend until explicitly corrected or expired', async () => {
  const { state, a, m, person } = await setup()
  feedback(state, 'rejected', a, m)
  assert.match(eligibility(state, person, a, clock()), /拒绝/)
  assert.equal(eligibility(state, person, a, clock() + 31 * DAY), '')
  assert.ok(!(await rank(a, state)).matches.some(x => x.contactId === m.contactId))
  assert.equal(eligibility(state, person, a, clock(), undefined, true), '')
  feedback(state, 'corrected', a, m)
  assert.equal(eligibility(state, person, a, clock()), '')
  assert.ok((await rank(a, state)).matches.some(x => x.contactId === m.contactId))
})
test('edited drafts are checked against exclusions, prior drafts, and original content across channels', async () => {
  const { state, a, m, person } = await setup()
  const changed = '这次读书会想讨论的是独立判断力。'
  person.interests.push({ label: '美食', level: '不感兴趣' })
  assert.throws(() => dispatch(state, a, m, 'WhatsApp', '要去吃火锅吗？', 'reviewed'), /排除/)
  dispatch(state, a, m, 'WhatsApp', changed, 'reviewed')
  assert.match(eligibility(state, person, await input(state, changed), clock(), 'Telegram'), /相同/)
  assert.match(eligibility(state, person, a, clock()), /相同/)
  const another = await input(state, '人类直觉是推理还是经验？')
  assert.throws(() => dispatch(state, another, m, 'Telegram', changed, 'reviewed'), /相同/)
  assert.doesNotMatch(JSON.stringify(state.events), /读书会/)
})
test('Chinese link paths, English concepts and unfamiliar ideas produce explainable recommendations', async () => {
  const { state } = await setup()
  for (const [idea, expected] of [
    ['https://example.test/胶片摄影', 'demo-3'],
    ['https://example.test/ai-human-thinking', 'demo-0'],
    ['人类直觉是推理还是经验？', 'demo-0'],
    ['大模型会让我们更有创造力，还是越来越像彼此？', 'demo-1'],
    ['周末去山里徒步，找个地方看日落吧', 'demo-2'],
    ['你是否会更愿意让 ChatGPT 替你作决定？', 'demo-0'],
    ['独立乐队今晚在海边演出！', 'demo-6'],
  ]) assert.equal((await rank(await input(state, idea), state)).matches[0]?.contactId, expected, idea)
  const d = await input(state, 'https://example.test/哈勃望远镜')
  assert.equal((await rank(d, state)).matches.length, 0)
  const encoded = await input(state, 'https://example.test/' + encodeURIComponent('哈勃望远镜'))
  assert.deepEqual(encoded.fingerprints, d.fingerprints)
  const media = await analyze({ text: '', media: { digest: 'ink', type: '图片', tags: ['咖啡', '内部资料'] } }, state.salt)
  assert.ok(media.risks.length)
})
test('no account URLs, intent endpoints, group invites or arbitrary schemes can be smuggled into X and Telegram', () => {
  for (const val of ['https://x.com/compose/post', 'https://x.com/i/chat/group_join/1/qwerty', 'https://x.com/i/chat/123-124?open=1',
    'https://x.com.example/test', 'https://x.com@bad.example/user', 'javascript:alert(1)', 'https://x.com/intent', '@compose',
    'https://x.com/messages/compose?recipient_id=123&text=oops', 'https://x.com/share']) assert.equal(adapters.X.normalize(val), undefined, val)
  for (const val of ['https://t.me/share/url?a=1', '@joinchat', 'tg://proxy?key=x', 'https://t.me/+Abcdefg',
    'https://t.me/friend?text=other', 'mailto:a@b.org']) assert.equal(adapters.Telegram.normalize(val), undefined, val)
  assert.equal(adapters.X.normalize('https://x.com/Example?s=20'), '@example')
  assert.equal(adapters.X.normalize('https://twitter.com/messages/compose?recipient_id=9200000000000000012'), '9200000000000000012')
  assert.equal(adapters.Telegram.normalize('t.me/Friend_001'), 'friend_001')
})
test('local reranking is bounded, validates its permutation, and is bypassed for risky content', async () => {
  const { state, a } = await setup()
  const embed = async (texts: string[]) => texts.map(() => new Float32Array([.6]))
  const invalid = await rank(a, state, { embed, rerank: async () => [0, 0, 1000] })
  assert.equal(invalid.model, 'BGE')
  const valid = await rank(a, state, { embed, rerank: async () => [1, 0] })
  assert.equal(valid.model, 'BGE + Qwen')
  assert.deepEqual(valid.matches.map(m => m.contactId).sort(), ['demo-0', 'demo-1'])
  assert.ok(valid.matches.every(m => Math.abs(invalid.matches.find(x => x.contactId === m.contactId)!.score - m.score) <= 5))
  let called = false
  await rank({ ...a, risks: ['私密'] }, state, { embed, rerank: async () => { called = true; return [1, 0] } })
  assert.equal(called, false)
})
