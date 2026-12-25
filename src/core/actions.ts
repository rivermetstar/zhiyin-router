import { decide } from './policy.ts'
import { uid, DAY, type State, type LogEntry, type Match, type Analysis, type Platform, type Action } from './types.ts'
import { prepareHandoff } from '../platforms/adapters.ts'

export function log(state: State, action: Action, fields: Partial<Omit<LogEntry, 'action' | 'id'>> = {}) {
  const now = Date.now()
  const e: LogEntry = { id: uid(), time: now, action, ...fields }
  state.events = [e, ...state.events.filter(x => now - x.time < 180 * DAY)]
  return e.id
}

export function feedback(state: State, action: 'rejected' | 'accepted' | 'skipped' | 'corrected' | 'declined', a: Analysis, m?: Match) {
  log(state, action, { contactId: m?.contactId, topics: m?.topics ?? a.topics,
    score: m?.score, fingerprints: a.fingerprints, platform: m?.platform })
}
export function dispatch(state: State, a: Analysis, match: Match, platform: Platform, draft: string,
  approval: 'auto' | 'reviewed' | 'confirmed', includeText = true, system = false) {
  if (system && (state.scope !== 'personal' || approval === 'auto' || platform === 'X')) throw Error('该渠道无法使用系统分享')
  const result = decide(state, a, match, draft, platform, Date.now(), approval)
  if (result.kind === 'blocked') throw Error(result.reason)
  const person = state.contacts.find(c => c.id === match.contactId)!
  const channel = person.channels.find(ch => ch.platform === platform)!
  const handoff = system ? { kind: 'system' as const, prefilled: false, url: undefined } :
    prepareHandoff(state.scope, channel, draft, result.warnings.length > 0 &&
    result.warnings.some(w => w !== '新联系人' && w !== '匹配把握较低'), includeText)
  const action = handoff.kind === 'simulation' ? approval === 'auto' ? 'automatic' : 'simulated'
    : handoff.kind === 'system' ? 'system' : handoff.kind === 'link' ? 'opened' : 'copied'
  const id = log(state, action, { platform, contactId: match.contactId, topics: match.topics,
    score: match.score, fingerprints: result.fingerprints })
  return { ...handoff, id }
}
