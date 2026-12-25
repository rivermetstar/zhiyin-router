import { normalizeX } from './adapters.ts'
import { blankContact, parseInterests, validateContact } from '../core/contacts.ts'
import { log } from '../core/actions.ts'
import type { State } from '../core/types.ts'
import type { XRow } from '../../server/x.ts'

export const maxXBytes = 8 * 1024 * 1024
export const maxXRows = 10_000
export type XEntry = { name: string; userId: string; handle?: string }
export type XPreview = { entries: XEntry[]; skipped: number; duplicates: number; conflicts: number }

function nameOf(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 512) return ''
  return raw.replace(/[\p{Cc}\p{Cs}\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '')
    .replace(/\s+/g, ' ').trim().slice(0, 30).replace(/[\ud800-\udbff]$/, '').trim()
}
const validId = (id: unknown): id is string => typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id)
const invalid = '请选择 X 存档 ZIP、data/following.js 或只含关注账号的 JSON。请勿选择私信文件。'

export function readXArchive(text: string): XRow[] {
  if (text.length > maxXBytes) throw Error('文件超过 8 MB，请分批导入关注列表。')
  const body = text.trim()
  const prefix = /^window\.YTD\.following\.part\d+\s*=\s*/.exec(body)
  // Never evaluate an export, load the URLs inside it or inspect other files in the ZIP.
  const source = prefix ? body.slice(prefix[0].length).replace(/;\s*$/, '') : body
  if (!source.startsWith('[')) throw Error(invalid)
  let data
  try { data = JSON.parse(source) }
  catch { throw Error(invalid) }
  if (!Array.isArray(data)) throw Error(invalid)
  if (data.length > maxXRows) throw Error('每批最多导入 10,000 位关注对象。')
  return data.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error(invalid)
    if (item.following && Object.keys(item).length === 1 &&
        Object.keys(item.following).every(k => ['accountId', 'userLink'].includes(k))) {
      return { id: item.following.accountId }
    }
    if (!prefix && 'id' in item && Object.keys(item).every(k => ['id', 'username', 'name'].includes(k))) {
      return { id: item.id, username: item.username, name: nameOf(item.name) }
    }
    throw Error(invalid)
  })
}

export function previewX(rows: XRow[], state: State): XPreview {
  if (!Array.isArray(rows) || rows.length > maxXRows) throw Error('每批最多导入 10,000 位关注对象。')
  const result: XPreview = { entries: [], skipped: 0, duplicates: 0, conflicts: 0 }
  const ids = new Map<string, string | undefined>()
  const handles = new Map<string, string | undefined>()
  for (const c of state.contacts) for (const ch of c.channels) {
    if (ch.platform !== 'X') continue
    const handle = ch.x?.handle ?? (ch.account.startsWith('@') ? ch.account.toLowerCase() : undefined)
    const id = validId(ch.account) ? ch.account : undefined
    if (id) ids.set(id, handle)
    if (handle) handles.set(handle, id)
  }
  const entries: XEntry[] = []
  const byId = new Map<string, string>()
  const byHandle = new Map<string, string>()
  const ambiguous = new Set<string>()
  for (const row of rows) {
    if (!validId(row?.id)) { result.skipped++; continue }
    const userId = row.id
    const handle = typeof row.username === 'string' && /^@?[a-zA-Z0-9_]{1,15}$/.test(row.username)
      ? normalizeX('@' + row.username.replace(/^@/, '')) : undefined
    if (row.username != null && !handle) { result.skipped++; continue }
    if (handle) {
      // Quarantine both sides of a conflict, including the first row in this batch.
      const prior = byHandle.get(handle)
      if (prior && prior !== userId) { ambiguous.add(prior); ambiguous.add(userId) }
      if (byId.has(userId) && byId.get(userId) !== handle) ambiguous.add(userId)
      byId.set(userId, handle)
      byHandle.set(handle, userId)
    }
    entries.push({ userId, handle, name: handle ? nameOf(row.name) || handle : 'X · ' + userId })
  }
  for (const entry of entries) {
    const { userId, handle } = entry
    if (ambiguous.has(userId) || (handle && ((handles.get(handle) && handles.get(handle) !== userId) ||
        (ids.get(userId) && ids.get(userId) !== handle)))) {
      result.conflicts++
      continue
    }
    if ((!handle && byId.has(userId)) || ids.has(userId) || (handle && handles.has(handle))) {
      result.duplicates++
      continue
    }
    ids.set(userId, handle)
    if (handle) handles.set(handle, userId)
    result.entries.push(entry)
  }
  return result
}

function checkedEntries(state: State, selected: XEntry[], consent: boolean) {
  if (state.scope !== 'personal' || !consent) throw Error('请解锁个人空间并确认导入权限。')
  if (!selected.length || selected.length > maxXRows) throw Error('请选择要保存的联系人。')
  const check = previewX(selected.map(({ name, userId, handle }) => ({ name, id: userId, username: handle })), state)
  if (check.entries.length !== selected.length) throw Error('联系人有重复或已变更，请重新预览。')
  return check.entries
}

export function stageX(state: State, selected: XEntry[], consent: boolean) {
  if (state.xPending?.rows.length) throw Error('已有暂存名单，请先处理。')
  const rows = checkedEntries(state, selected, consent)
    .map(({ userId, name, handle }) => ({ id: userId, username: handle?.slice(1), name }))
  state.xPending = { rows, created: Date.now() }
}

export function saveX(state: State, selected: XEntry[], consent: boolean, labels = '') {
  const checked = checkedEntries(state, selected, consent)
  const interests = parseInterests(labels, '', '')
  const empty = { ...state, contacts: [] }
  const people = checked.map(({ name, userId, handle }) => validateContact(empty, {
    ...blankContact(), name, preferred: 'X', interests: structuredClone(interests),
    channels: [{ platform: 'X', account: userId, enabled: false, x: { userId, handle, pending: true } }],
  }))
  state.contacts.push(...people)
  if (state.xPending) {
    const saved = new Set(checked.map(row => row.userId))
    state.xPending.rows = state.xPending.rows.filter(row => !saved.has(row.id))
    if (!state.xPending.rows.length) delete state.xPending
  }
  log(state, 'imported', { platform: 'X', note: people.length + ' 位，默认停用' })
}
