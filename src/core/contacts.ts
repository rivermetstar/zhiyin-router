import { PLATFORMS, DAY, unique, uid, type Interest, type State, type Contact, type Platform } from './types.ts'
import { sameAccount, adapters } from '../platforms/adapters.ts'

export function blankContact(): Contact {
  return { name: '', id: uid(), nickname: '', interests: [], question: '', relation: '', shared: '',
    depth: '都可以', formats: ['文字', '链接'], intents: ['分享', '讨论'], preferred: 'Telegram',
    weeklyLimit: 2, familiar: false, allowed: false, channels: [] }
}
export const splitLabels = (s: string) => unique(s.split(/[,，;；、\n]/).map(x => x.trim()).filter(Boolean))
export function parseInterests(long: string, short: string, negative: string, current: Interest[] = [], now = Date.now()) {
  const labels = new Map<string, Interest>()
  for (const label of splitLabels(long)) labels.set(label, { label, level: '长期' })
  for (const label of splitLabels(short)) {
    const old = current.find(i => i.label === label && i.level === '近期' && (i.until ?? 0) > now)
    labels.set(label, old ?? { label, level: '近期', until: now + 14 * DAY })
  }
  for (const label of splitLabels(negative)) labels.set(label, { label, level: '不感兴趣' })
  return [...labels.values()]
}
export function validateContact(state: State, raw: Contact): Contact {
  const c = { ...raw, name: raw.name.trim(), relation: raw.relation.trim() }
  if (!c.name || c.name.length > 30) throw Error('请填写 1–30 字的名字')
  const pendingImport = !c.allowed && c.channels.some(ch => ch.telegram || ch.x)
  if (!pendingImport && !c.interests.some(t => t.level !== '不感兴趣') && !c.question.trim()) throw Error('请填写感兴趣的话题或喜欢讨论的问题')
  if (c.interests.length > 20 || c.interests.some(i => !i.label || i.label.length > 36)) throw Error('最多 20 个兴趣，每个不超过 36 字')
  if (!Number.isInteger(c.weeklyLimit) || c.weeklyLimit < 1 || c.weeklyLimit > 20) throw Error('每 7 天分享次数须在 1 到 20 之间')
  if (c.channels.length === 0) throw Error('请至少填写一个联系账号')
  if (unique(c.channels.map(x => x.platform)).length !== c.channels.length) throw Error('同平台只保留一个账号')
  c.channels = c.channels.map(ch => {
    if (ch.platform === 'Telegram' && ch.telegram?.userId && !ch.account && !ch.enabled) return ch
    const account = adapters[ch.platform]?.normalize(ch.account.trim())
    if (!account) throw Error('请检查' + adapters[ch.platform].field + '的格式')
    const channel = { ...ch, account }
    if (ch.x && (ch.platform !== 'X' || ch.x.userId !== account ||
        (ch.x.handle && (ch.x.handle[0] !== '@' || adapters.X.normalize(ch.x.handle) !== ch.x.handle)))) throw Error('请重新核对 X 账号')
    if (ch.x && !ch.x.handle && ch.enabled && c.name === 'X · ' + account) throw Error('仅有 X 数字 ID，请先核对身份并填写名字')
    const found = state.contacts.find(p => p.id !== c.id && p.channels.some(k => sameAccount(k, channel)))
    if (found) throw Error('该账号已属于' + found.name + '。请编辑原联系人，或在列表中合并身份。')
    return channel
  })
  if (!c.channels.some(ch => ch.platform === c.preferred && ch.enabled)) {
    c.preferred = (c.channels.find(ch => ch.enabled) ?? c.channels[0]).platform
  }
  return c
}
export function saveContact(state: State, raw: Contact) {
  const c = validateContact(state, raw)
  // An edited or merged contact is no longer a new, unreviewed import.
  c.channels = c.channels.map(reviewedChannel)
  if (state.contacts.some(p => p.id === c.id)) state.contacts = state.contacts.map(p => p.id === c.id ? c : p)
  else state.contacts.push(c)
  state.grants = state.grants.filter(g => g.contactId !== c.id)
}
export function reviewedChannel(ch: Contact['channels'][number]): Contact['channels'][number] {
  if (ch.telegram?.pending) return { ...ch, telegram: { userId: ch.telegram.userId } }
  if (ch.x?.pending) return { ...ch, x: { userId: ch.x.userId, handle: ch.x.handle } }
  return ch
}
export function merge(state: State, into: string, from: string) {
  const a = state.contacts.find(c => c.id === into)
  const b = state.contacts.find(c => c.id === from)
  if (!a || !b || a === b) throw Error('请选择另一位联系人')
  if (a.channels.some(x => b.channels.some(y => x.platform === y.platform))) throw Error('同平台有两个账号，请先编辑并保留正确的账号')
  const weight = { 近期: 1, 长期: 2, 不感兴趣: 3 }
  const interests = new Map<string, Interest>()
  for (const i of [...a.interests, ...b.interests]) {
    const saved = interests.get(i.label)
    if (!saved || weight[i.level] > weight[saved.level]) interests.set(i.label, i)
  }
  state.contacts = state.contacts.filter(c => c.id !== from)
  saveContact(state, { ...a, channels: [...a.channels, ...b.channels], interests: [...interests.values()],
    question: unique([a.question, b.question].filter(Boolean)).join('；').slice(0, 180),
    shared: unique([a.shared, b.shared].filter(Boolean)).join('；').slice(0, 180),
    allowed: a.allowed && b.allowed, familiar: a.familiar && b.familiar, weeklyLimit: Math.min(a.weeklyLimit, b.weeklyLimit) })
  state.grants = state.grants.filter(g => g.contactId !== from && g.contactId !== into)
  state.events = state.events.map(e => e.contactId === from ? { ...e, contactId: into } : e)
}

// Only a small, intentionally created address book is accepted. Raw chats and permissions are ignored.
export function readImport(text: string, state: State) {
  if (text.length > 256_000) throw Error('请分批导入，每批最多 100 人')
  const rows: unknown = JSON.parse(text)
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw Error('请选择含 1–100 条联系人的 JSON 数组')
  const copy = structuredClone(state)
  return rows.map((row, index) => {
    if (!row || typeof row.name !== 'string' || typeof row.interests !== 'string' ||
        !row.accounts || typeof row.accounts !== 'object' || row.messages || row.chats) throw Error('第 ' + (index + 1) + ' 条不是联系人资料')
    const person = blankContact()
    person.name = row.name
    person.interests = parseInterests(row.interests, '', '')
    person.channels = PLATFORMS.filter(p => typeof row.accounts[p] === 'string' && row.accounts[p])
      .map((p: Platform) => ({ platform: p, account: row.accounts[p], enabled: false }))
    const validated = validateContact(copy, person)
    copy.contacts.push(validated)
    return validated
  })
}
