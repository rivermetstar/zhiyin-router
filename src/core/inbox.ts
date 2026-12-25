import { analyze, detectRisks } from './analyze.ts'
import { rank } from './rank.ts'
import { uid, type Results, type State } from './types.ts'

export type QueuedIdea = { id: string; text: string; time: number; ready?: { rev: number; data: Results }; failed?: boolean }
export const inboxLimit = 12

// A shared shortcut URL is untrusted. Never request the URL, activate a
// contact, persist its text, invoke an external model, or send on receipt.
export function parseShortcut(hash: string) {
  if (!hash.startsWith('#share=')) return
  let value = ''
  if (hash.length <= 36_008) try { value = decodeURIComponent(hash.slice(7)).trim() } catch { /* malformed input */ }
  if (!value || value.length > 3000 || detectRisks(value).length) throw Error('快捷指令只接收非敏感的公开内容。请在应用内核对后手动输入。')
  return value
}
export function enqueue(list: QueuedIdea[], value: string) {
  const text = value.trim()
  if (!text || text.length > 3000) throw Error('请输入 1–3,000 字的内容。')
  if (list.some(item => item.text === text)) throw Error('这条内容已在待确认队列里。')
  if (list.length >= inboxLimit) throw Error('请先处理已收到的内容，本次最多暂存 12 条。')
  return [{ id: uid(), text, time: Date.now() }, ...list]
}
export async function planIdea(text: string, state: State, embed?: (texts: string[]) => Promise<Float32Array[]>) {
  if (state.paused) throw Error('已暂停分发')
  const analysis = await analyze({ text }, state.salt, state.contacts.flatMap(c => c.interests.map(i => i.label)))
  const manual = { ...state, mode: state.mode === '仅推荐' ? '仅推荐' as const : '半自动' as const }
  return rank(analysis, manual, { embed })
}
