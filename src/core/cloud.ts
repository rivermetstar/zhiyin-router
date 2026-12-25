import { detectRisks } from './analyze.ts'
import { unique, type Results, type State } from './types.ts'

export type Review = {
  idea: string
  intent: string
  candidates: { topics: string[]; question: string; preferences: string[] }[]
}
export type Judgement = { focus: string; ranking: { index: number; reason: string; opener: string }[] }

export function reviewInput(result: Results, state: State): Review {
  const a = result.analysis
  if (a.risks.length || !result.matches.length) throw Error('敏感内容或没有候选时仅在本机处理')
  const scrub = (text: string) => {
    let value = text.replace(/(?:https?:\/\/|www\.)\S+|@[\w.]+|\d{6,}/giu, '…')
    for (const c of state.contacts) {
      for (const name of [c.name, c.nickname, ...c.channels.flatMap(ch => [ch.account, ch.x?.handle?.slice(1) ?? ''])]) {
        if (name.trim().length >= 2) value = value.replaceAll(name, '某人')
      }
    }
    return value.slice(0, 380)
  }
  const data = {
    idea: scrub(a.text) || a.topics.join('、'),
    intent: a.intent,
    candidates: result.matches.map(m => {
      const c = state.contacts.find(x => x.id === m.contactId)!
      return {
        topics: c.interests.filter(i => i.level === '长期').slice(0, 5).map(i => scrub(i.label)),
        question: scrub(c.question).slice(0, 90), preferences: [...c.intents, ...c.formats, c.depth],
      }
    }),
  }
  if (detectRisks(JSON.stringify(data)).length) throw Error('资料含敏感信息，已保留本机结果')
  return data
}
export function validateJudgement(value: unknown, count: number): Judgement {
  const obj = value as Judgement
  const valid = (s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 120 &&
    !/https?:|www\.|@\w|[<>]/i.test(s) && !detectRisks(s).length
  if (!obj || !valid(obj.focus) || !Array.isArray(obj.ranking) || count !== obj.ranking.length ||
    !obj.ranking.every(r => r && Number.isInteger(r.index) && r.index >= 0 && r.index < count &&
      valid(r.reason) && valid(r.opener)) || unique(obj.ranking.map(r => r.index)).length !== count) throw Error('精排结果未通过校验')
  return { focus: obj.focus, ranking: obj.ranking.map(({ index, reason, opener }) => ({ index, reason, opener })) }
}
export function applyReview(result: Results, state: State, response: Judgement, provider: 'DeepSeek' | 'ChatGPT' | '手动复核'): Results {
  const reviewed = validateJudgement(response, result.matches.length)
  const matches = reviewed.ranking.map(({ index, reason, opener }, place) => {
    const m = result.matches[index]
    const c = state.contacts.find(p => p.id === m.contactId)!
    const delta = reviewed.ranking.length === 1 ? 0 : Math.round(5 - 10 * place / (reviewed.ranking.length - 1))
    const draft = !m.draft || result.analysis.hasFile ? m.draft :
      (c.nickname || c.name) + '，' + opener + '\n' + result.analysis.text
    return { ...m, score: Math.min(98, m.score + delta), reason, draft, autoEligible: false }
  }).filter(m => m.score >= 60).sort((a, b) => b.score - a.score)
  return { ...result, matches, review: { provider, focus: reviewed.focus } }
}
