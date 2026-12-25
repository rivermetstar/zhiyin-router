import { chooseChannel } from '../platforms/adapters.ts'
import { autoAllowed, eligibility } from './policy.ts'
import { learned } from './learn.ts'
import { writeDraft } from './draft.ts'
import { findTopics } from './topics.ts'
import { unique, type Analysis, type Contact, type Results, type Match, type State } from './types.ts'

type Vectorizer = (texts: string[]) => Promise<Float32Array[]>
export type RerankRow = { interests: string[]; question: string; relation: string; intents: string[] }
export type Reranker = (content: string, people: RerankRow[]) => Promise<number[]>
type Options = { embed?: Vectorizer; rerank?: Reranker; now?: number }

function active(person: Contact, now: number) {
  return person.interests.filter(t => t.level === '长期' || (t.level === '近期' && (t.until ?? 0) > now))
}
export function profileText(c: Contact, now: number) {
  return [c.question, active(c, now).map(i => i.label).join('、')].filter(Boolean).join('。')
}

function similarity(a: Float32Array, b: Float32Array) {
  if (!a?.length || b?.length !== a.length) return 0
  let dot = 0
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i]
  return Number.isFinite(dot) ? Math.min(1, Math.max(0, dot)) : 0
}

function explain(person: Contact, topics: string[], a: Analysis, recent: boolean, delta: number, semanticOnly: boolean) {
  const subject = topics.slice(0, 2).join('、')
  const q = person.question.replace(/[。？！?！]+$/u, '')
  if (semanticOnly) return '这段话与' + (q ? '「' + q + '」' : '对方的兴趣') + '语义相近，建议先确认。'
  const related = q && findTopics(q, topics).some(t => topics.includes(t))
  const focus = related ? '喜欢聊「' + q + '」' : ''
  const intro = recent ? '最近对' + subject + '感兴趣' : '长期关注' + subject
  const extra = delta >= 4 ? '此前的反馈也支持这次推荐' :
    delta < 0 ? '之前有过不合适的推荐，这次已降低分数' :
    person.intents.includes(a.intent) ? ({
      讨论: '喜欢深入讨论这类问题', 分享: '平时就喜欢互相分享这类内容',
      邀约: '适合一起安排这次活动', 倾诉: '是你标记过可以倾诉的朋友', 求助: '愿意一起想办法',
    }[a.intent]) : person.formats.includes(a.format) ? '也偏好' + a.format + '交流' : ''
  return [intro, focus || extra, focus && delta !== 0 ? extra : ''].filter(Boolean).join('，') + '。'
}

export async function rank(a: Analysis, state: State, options: Options = {}): Promise<Results> {
  const now = options.now ?? Date.now()
  const out: Results = { analysis: a, matches: [], excluded: {}, model: '本地规则' }
  const exclude = (reason: string) => { out.excluded[reason] = (out.excluded[reason] ?? 0) + 1 }
  if (state.paused || a.opaque || !a.meaning) return out
  const pool = state.contacts.filter(c => {
    const issue = eligibility(state, c, a, now)
    if (issue) { exclude(issue); return false }
    if (a.intent === '倾诉' && (!c.familiar || !c.intents.includes('倾诉'))) { exclude('关系场景不合适'); return false }
    return true
  })
  if (!pool.length) return out
  let cosines: number[] = []
  if (options.embed) {
    try {
      const [query, ...profiles] = await options.embed([a.meaning, ...pool.map(c => profileText(c, now))])
      if (!query || profiles.length !== pool.length) throw Error('未能生成全部向量')
      cosines = profiles.map(v => similarity(query, v))
      out.model = 'BGE'
    } catch { /* A local model download may still be in flight. No remote fallback. */ }
  }
  const sorted = [...cosines].sort((x, y) => y - x)
  for (const [index, c] of pool.entries()) {
    const interests = active(c, now)
    const evidence = interests.filter(i => a.topics.includes(i.label))
    const long = evidence.filter(i => i.level === '长期')
    const exact = evidence.map(i => i.label)
    const recent = !long.length && evidence.length > 0
    const sim = cosines[index] ?? 0
    const delta = learned(state.events, c.id, exact.length ? exact : a.topics, now)
    const previous = !exact.length && delta >= 4 && a.topics.length > 0
    const semanticOnly = !exact.length && !previous
    const known = interests.length > 0 || Boolean(c.question)
    // A weak vector hit alone never creates a recipient. Require a clear lead and meaningful text.
    if (semanticOnly && (!known || sim < 0.53 || sim !== sorted[0] || sim - (sorted[1] ?? 0) < 0.045 ||
        a.meaning.replace(/[\p{P}\s]/gu, '').length < 5 || a.mediaOnly)) continue
    const channel = chooseChannel(c, a.format)!
    const semantic = Math.min(16, Math.max(0, Math.round((sim - 0.33) * 38)))
    const intent = c.intents.includes(a.intent) ? 8 : -3
    const form = c.formats.includes(a.format) ? 4 : 0
    const depth = c.depth === a.depth ? 4 : c.depth === '都可以' ? 2 : 0
    const questionMatch = findTopics(c.question, exact).filter(t => exact.includes(t))
    const specificity = questionMatch.length > 1 ? 4 : questionMatch.length ? 2 : 0
    const relationship = c.familiar ? 2 : 0
    const score = semanticOnly ? Math.min(76, Math.round(59 + (sim - 0.5) * 42) + delta) :
      Math.min(98, (previous ? 51 : recent ? 48 : 61) + Math.min(8, 5 * Math.max(0, long.length - 1)) +
        intent + form + depth + relationship + specificity + semantic + delta)
    if (score < 60) continue
    const topics = exact.length ? exact : previous ? a.topics : interests.slice(0, 1).map(t => t.label)
    const reason = previous ? '你曾把「' + topics.join('、') + '」这类内容改荐给这位朋友。' :
      explain(c, topics, a, recent, delta, semanticOnly)
    out.matches.push({
      contactId: c.id, score, platform: channel.platform, reason, topics,
      draft: state.mode === '仅推荐' ? '' : writeDraft(a, c, topics),
      semanticOnly: semanticOnly || previous, autoEligible: false,
    })
  }
  const byScore = (m: Match, n: Match) => n.score - m.score
  out.matches = out.matches.sort(byScore).slice(0, 6)
  if (out.model === 'BGE' && options.rerank && out.matches.length > 1 && a.risks.length === 0) {
    try {
      const rows = out.matches.map(m => {
        const c = pool.find(p => p.id === m.contactId)!
        return { interests: active(c, now).map(t => t.label), question: c.question, relation: c.relation, intents: c.intents }
      })
      const order = await options.rerank(a.meaning, rows)
      if (order.length !== rows.length || unique(order).length !== rows.length ||
          order.some(i => !Number.isInteger(i) || i < 0 || i >= rows.length)) throw Error('invalid order')
      out.matches = out.matches.map((m, i) => ({
        ...m, score: Math.min(98, m.score + Math.round(5 - 10 * order.indexOf(i) / (order.length - 1))),
      })).filter(m => m.score >= 60).sort(byScore)
      out.model = 'BGE + Qwen'
    } catch { /* Invalid model output cannot authorize delivery or invent a recipient. */ }
  }
  out.matches = out.matches.slice(0, 3)
  out.matches.forEach(m => {
    m.autoEligible = out.model !== '本地规则' && autoAllowed(state, pool.find(p => p.id === m.contactId)!, a, m, now)
  })
  return out
}
