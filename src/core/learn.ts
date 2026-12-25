import { DAY, type LogEntry, type ResponseKind } from './types.ts'

const signals: Record<ResponseKind, number> = { 聊得很深入: 9, 感兴趣: 6, 没兴趣: -14, 未回复: 0 }
const decisions: Partial<Record<LogEntry['action'], number>> = {
  accepted: 3, corrected: 6, rejected: -9, simulated: 2, automatic: 0,
}

export function learned(events: LogEntry[], id: string, labels: string[], now: number) {
  if (labels.length === 0) return 0
  let sum = 0
  const seen = new Set<string>()
  for (const e of events) {
    if (e.contactId !== id || !e.topics?.some(t => labels.includes(t))) continue
    const signal = e.response && e.response !== '未回复' ? signals[e.response] :
      e.delivery === '已手动发送' ? 2 : e.delivery === '没有发送' ? 0 : (decisions[e.action] ?? 0)
    if (!signal) continue
    // Repeated clicks on the same recommendation count once. Silence never supplies negative evidence.
    const key = e.fingerprints?.[0] ?? e.id
    if (seen.has(key)) continue
    seen.add(key)
    const age = Math.max(0, now - (e.respondedAt ?? e.time))
    sum += signal * Math.pow(0.5, age / (45 * DAY))
  }
  return Math.max(-24, Math.min(12, Math.round(sum)))
}
