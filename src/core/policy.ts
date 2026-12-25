import { contentKeys, detectRisks } from './analyze.ts'
import { findTopics } from './topics.ts'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { DAY, unique, type Analysis, type Contact, type LogEntry, type Match, type Platform, type State } from './types.ts'
import { adapters, chooseChannel } from '../platforms/adapters.ts'

export const isAttempt = (e: LogEntry) =>
  ['simulated', 'automatic', 'opened', 'copied', 'system'].includes(e.action) && e.delivery !== '没有发送'

export function eligibility(state: State, person: Contact, a: Analysis, now: number, platform?: Platform, correcting = false) {
  if (state.paused) return '已暂停分发'
  if (!person.allowed) return '未授权联系'
  if (person.interests.some(t => t.level === '不感兴趣' && a.topics.includes(t.label))) return '排除的兴趣'
  const channel = platform ? person.channels.find(c => c.platform === platform) : chooseChannel(person, a.format)
  if (!channel?.enabled || adapters[channel.platform]?.normalize(channel.account) !== channel.account) return '渠道不可用'
  const attempts = state.events.filter(e => e.contactId === person.id && isAttempt(e))
  if (attempts.some(e => now - e.time < 30 * DAY && e.fingerprints?.some(f => a.fingerprints.includes(f)))) return '近期已分享相同内容'
  const feedback = state.events.find(e => e.contactId === person.id && now - e.time < 30 * DAY &&
    (e.action === 'rejected' || e.action === 'corrected') && e.fingerprints?.some(f => a.fingerprints.includes(f)))
  if (!correcting && feedback?.action === 'rejected') return '已拒绝这次推荐'
  if (attempts.filter(e => now - e.time < 7 * DAY).length >= person.weeklyLimit) return '已达本周频率上限'
  return ''
}

export function confirmationReasons(person: Contact, match: Match, a: Analysis, edited: string) {
  return unique([...a.risks, ...detectRisks(edited),
    ...(!person.familiar ? ['新联系人'] : []),
    ...(match.score < 78 || match.semanticOnly || a.mediaOnly || a.opaque ? ['匹配把握较低'] : []),
  ])
}

// Only the sandbox has a delivery adapter. No grant can turn a chat link into a send API.
export function autoAllowed(state: State, person: Contact, a: Analysis, m: Match, now: number) {
  if (state.scope !== 'demo' || state.mode !== '授权自动' || eligibility(state, person, a, now, m.platform)) return false
  if (confirmationReasons(person, m, a, m.draft).length || m.score < 88 || !m.draft ||
      a.hasFile || a.links.length || a.intent === '倾诉' || a.intent === '求助' || !a.topics.length) return false
  const grant = state.grants.find(g => g.contactId === person.id && g.expiresAt > now &&
    g.platform === m.platform && g.account === person.channels.find(c => c.platform === m.platform)?.account)
  if (!grant || !a.topics.every(topic => grant.topics.includes(topic))) return false
  const count = state.events.filter(e => e.contactId === person.id && isAttempt(e) && now - e.time < 7 * DAY).length
  return count < grant.maxWeekly && m.topics.some(t => person.interests.some(i => i.label === t && i.level === '长期'))
}

export type Decision = { kind: 'allowed'; warnings: string[]; fingerprints: string[] } | { kind: 'blocked'; reason: string }

export function decide(state: State, a: Analysis, m: Match, draft: string, platform: Platform, now: number,
  approval: 'auto' | 'confirmed' | 'reviewed'): Decision {
  const blocked = (reason: string): Decision => ({ kind: 'blocked', reason })
  const person = state.contacts.find(c => c.id === m.contactId)
  if (!person || !a.fingerprints.length || !Number.isFinite(m.score) || m.score < 60) return blocked('没有符合条件的推荐')
  if (state.mode === '仅推荐') return blocked('仅推荐模式无法分发')
  if (!draft.trim() || draft.length > 3600) return blocked('请检查草稿长度')
  const edited = draft !== m.draft
  const fingerprints = edited ? unique([...a.fingerprints, ...contentKeys(draft).map(key =>
    bytesToHex(sha256(utf8ToBytes(state.salt + '/' + key))))]) : a.fingerprints
  const topics = edited ? unique([...a.topics, ...findTopics(draft, person.interests.map(i => i.label))]) : a.topics
  const issue = eligibility(state, person, { ...a, topics, fingerprints }, now, platform)
  if (issue) return blocked(issue)
  if (approval === 'auto') {
    if (draft !== m.draft || platform !== m.platform || !autoAllowed(state, person, a, m, now)) return blocked('自动授权范围不足')
    return { kind: 'allowed', warnings: [], fingerprints }
  }
  const warnings = confirmationReasons(person, m, a, draft)
  if (warnings.length && approval !== 'reviewed') return blocked('请额外确认收件人和内容')
  return { kind: 'allowed', warnings, fingerprints }
}
