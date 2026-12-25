import { openDB } from 'idb'
import { createState } from './demo.ts'
import type { Scope, State } from '../core/types.ts'

type Box = { salt: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer }
type Entry = { rev: number; box?: Box; demo?: State }
const db = () => openDB('zhiyin-local-v1', 1, { upgrade(db) { db.createObjectStore('spaces') } })
let session: { key: CryptoKey; salt: Uint8Array<ArrayBuffer> } | undefined
const enc = new TextEncoder()
const aad = enc.encode('zhiyin.personal.v1')

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { key, salt }
}
function lock() { session = undefined }
async function seal(state: State): Promise<Box> {
  if (!session) throw Error('资料已锁定')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const { salt, key } = session
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, enc.encode(JSON.stringify(state)))
  return { iv, salt, ciphertext }
}
async function fetchEntry(scope: Scope): Promise<Entry | undefined> {
  const conn = await db()
  try { return await conn.get('spaces', scope) } finally { conn.close() }
}
export async function hasVault() { return Boolean(await fetchEntry('personal')) }
export async function openSpace(scope: Scope, password?: string, creating = false): Promise<State> {
  const record = await fetchEntry(scope)
  if (scope === 'demo') return record?.demo ?? createState()
  if (!record && !creating) throw Error('本机还没有个人资料')
  if (record && creating) throw Error('资料已存在，请重新解锁')
  if (password !== undefined) {
    if (password.length < 8) throw Error('口令至少 8 位')
    session = await derive(password, record?.box?.salt ?? crypto.getRandomValues(new Uint8Array(16)))
  }
  if (!session) throw Error('请先解锁资料')
  if (!record) return save(createState('personal'))
  if (!record.box) throw Error('无法读取资料')
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.box.iv, additionalData: aad }, session.key, record.box.ciphertext)
    const data = JSON.parse(new TextDecoder().decode(plain))
    if (data.rev !== record.rev || data.scope !== scope) throw Error()
    return data
  } catch {
    lock()
    throw Error('解锁失败，请检查口令和资料完整性')
  }
}

export class Conflict extends Error {}

// Encryption happens before the transaction. Compare-and-swap within one IDB write transaction
// prevents a stale tab from overriding pause, permissions or an already recorded handoff.
export async function save(state: State): Promise<State> {
  const next = { ...state, rev: state.rev + 1 }
  const entry: Entry = state.scope === 'personal'
    ? { rev: next.rev, box: await seal(next) } : { rev: next.rev, demo: next }
  const conn = await db()
  try {
    const tx = conn.transaction('spaces', 'readwrite')
    const existing: Entry | undefined = await tx.store.get(state.scope)
    if ((existing?.rev ?? 0) !== state.rev || (existing?.demo && existing.demo.salt !== state.salt)) {
      await tx.done
      throw new Conflict('资料已在其他窗口更新，请重新匹配')
    }
    await tx.store.put(entry, state.scope)
    await tx.done
    return next
  } finally { conn.close() }
}
export async function erase(state: State) {
  const conn = await db()
  try {
    const tx = conn.transaction('spaces', 'readwrite')
    const row: Entry | undefined = await tx.store.get(state.scope)
    if ((row?.rev ?? 0) !== state.rev) throw new Conflict('资料已更新，请稍后重试')
    await tx.store.delete(state.scope)
    await tx.done
  } finally { conn.close() }
}
export { lock }
