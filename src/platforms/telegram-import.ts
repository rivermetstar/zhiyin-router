import { normalizeTelegram } from './adapters.ts'
import { blankContact, parseInterests, validateContact } from '../core/contacts.ts'
import { log } from '../core/actions.ts'
import type { State, Contact } from '../core/types.ts'

export const maxExportBytes = 8 * 1024 * 1024
export const maxTelegramContacts = 10_000
export type TelegramRow = {
  user_id?: string | number
  first_name?: string
  last_name?: string
  phone_number?: string
  username?: string
}
export type TelegramEntry = {
  name: string
  userId?: string
  account: string
}
export type TelegramPreview = {
  entries: TelegramEntry[]
  skipped: number
  duplicates: number
  conflicts: number
}

function clean(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 512) return ''
  return raw.replace(/[\p{Cc}\p{Cs}\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '')
    .replace(/\s+/g, ' ').trim()
}

function validId(id: unknown) {
  if (typeof id === 'number' && !Number.isSafeInteger(id)) return
  if (typeof id !== 'number' && typeof id !== 'string') return
  if (/^[1-9]\d{0,15}$/.test(String(id)) && Number.isSafeInteger(Number(id))) return String(id)
}

function hasHistory(value: unknown): boolean {
  if (value == null) return false
  if (Array.isArray(value)) return value.length !== 0
  return typeof value !== 'object' || !('list' in value) || !Array.isArray(value.list) || value.list.length > 0
}

export function readTelegramExport(text: string): TelegramRow[] {
  if (text.length > maxExportBytes) throw Error('文件超过 8 MB，请只导出联系人列表。')
  let data
  try { data = JSON.parse(text.replace(/^\ufeff/, '')) }
  catch { throw Error('无法读取 JSON。请在 Telegram Desktop 选择机器可读 JSON 格式。') }
  if (hasHistory(data?.chats) || hasHistory(data?.left_chats) || hasHistory(data?.messages)) {
    throw Error('文件含聊天记录，已停止导入。请重新导出，只勾选联系人列表。')
  }
  const list = data?.contacts?.list
  if (!Array.isArray(list)) throw Error('没有找到联系人列表，请选择 Telegram Desktop 导出的 result.json。')
  if (list.length > maxTelegramContacts) throw Error('每批最多导入 10,000 位联系人。')
  // Drop dates, frequent_contacts, personal_information, unrecognized fields and all permissions.
  return list.map(row => ({
    user_id: validId(row?.user_id), first_name: clean(row?.first_name),
    last_name: clean(row?.last_name), phone_number: clean(row?.phone_number),
    username: clean(row?.username),
  }))
}

function indexBook(state: State) {
  const keys = new Map<string, string | undefined>()
  for (const person of state.contacts) {
    for (const channel of person.channels) {
      if (channel.platform !== 'Telegram') continue
      const id = channel.telegram?.userId
      if (id) keys.set('id:' + id, id)
      if (channel.account) keys.set(channel.account.toLowerCase(), id)
    }
  }
  return keys
}

export function previewTelegram(rows: TelegramRow[], state: State): TelegramPreview {
  if (!Array.isArray(rows) || rows.length > maxTelegramContacts) throw Error('每批最多导入 10,000 位联系人。')
  const book = indexBook(state)
  const result: TelegramPreview = { entries: [], skipped: 0, duplicates: 0, conflicts: 0 }
  for (const row of rows) {
    const userId = validId(row?.user_id)
    const rawPhone = clean(row?.phone_number)
    const phone = /^\+?[\d ()-]+$/.test(rawPhone) ?
      normalizeTelegram(rawPhone.startsWith('+') ? rawPhone : '+' + rawPhone) : undefined
    const handle = clean(row?.username)
    const username = /^@?[a-z][a-z0-9_]*$/i.test(handle) ? normalizeTelegram(handle) : undefined
    const account = username || phone || ''
    const label = [clean(row?.first_name), clean(row?.last_name)].filter(Boolean).join(' ')
    if ((!account && !userId) || (!label && !username && !phone)) { result.skipped++; continue }
    const keys = [userId && 'id:' + userId, username, phone].filter((s): s is string => !!s)
    if (keys.some(key => userId && book.get(key) && book.get(key) !== userId)) {
      result.conflicts++
      continue
    }
    if (keys.some(key => book.has(key))) { result.duplicates++; continue }
    for (const key of keys) book.set(key, userId)
    // Keep a single route. Do not retain an extra phone number behind a username.
    const name = (label || username || '尾号 ' + account.slice(-4)).slice(0, 30).replace(/[\ud800-\udbff]$/, '')
    result.entries.push({ name, account, userId })
  }
  return result
}

export function telegramAddress(entry: Pick<TelegramEntry, 'account'>) {
  const a = entry.account
  if (!a) return '仅有 ID · 待补账号'
  return a.startsWith('+') ? '号码尾号 ' + a.slice(-4) : '@' + a
}

// Validate every pending row and recheck all identities against the latest local revision.
// The input cannot grant permission or supply a model profile.
export function saveTelegram(state: State, selected: TelegramEntry[], consent: boolean, labels = '') {
  if (state.scope !== 'personal' || !consent) throw Error('请解锁个人空间并确认导入权限。')
  if (!selected.length || selected.length > maxTelegramContacts) throw Error('请选择要保存的联系人。')
  const check = previewTelegram(selected.map(({ name, userId, account }) => ({
    first_name: name, user_id: userId,
    ...(account.startsWith('+') ? { phone_number: account } : { username: account }),
  })), state)
  if (check.entries.length !== selected.length) throw Error('联系人有重复或已变更，请重新预览。')
  const interests = parseInterests(labels, '', '')
  // previewTelegram already uses a linear-time index including the existing address book.
  const empty = { ...state, contacts: [] }
  const people = check.entries.map(({ name, userId, account }) => validateContact(empty, {
    ...blankContact(), name, interests: structuredClone(interests),
    channels: [{ platform: 'Telegram', account, enabled: false, telegram: { userId, pending: true } }],
  }))
  state.contacts.push(...people)
  log(state, 'imported', { platform: 'Telegram', note: people.length + ' 位，默认停用' })
}

export function newTelegramContact(c: Contact) {
  const channel = c.channels[0]
  return !c.allowed && !c.familiar && c.channels.length === 1 && channel.platform === 'Telegram' &&
    channel.telegram?.pending === true && !channel.enabled && !!channel.account
}

// Separate from import. Never revive someone previously disabled by hand,
// a merged identity, a non-Telegram channel or an automatic grant.
export function allowTelegramMatching(state: State, ids: Set<string>, labels: string, consent: boolean) {
  if (state.scope !== 'personal' || !consent || !ids.size) throw Error('请选择获准联系的朋友并确认权限。')
  const people = state.contacts.filter(c => ids.has(c.id) && newTelegramContact(c))
  if (people.length !== ids.size || state.grants.some(g => ids.has(g.contactId))) throw Error('联系人或权限已变更，请重新选择。')
  const added = parseInterests(labels, '', '')
  const empty = { ...state, contacts: [] }
  const updated = new Map(people.map(person => {
    const channel = person.channels[0]
    const interests = [...person.interests, ...added.filter(i => !person.interests.some(t => t.label === i.label))]
    const next = validateContact(empty, {
      ...person, allowed: true, interests,
      channels: [{ ...channel, enabled: true, telegram: { userId: channel.telegram?.userId } }],
    })
    return [person.id, next]
  }))
  state.contacts = state.contacts.map(c => updated.get(c.id) ?? c)
  log(state, 'changed', { platform: 'Telegram', note: people.length + ' 位开始参与匹配，发送仍需确认' })
}
