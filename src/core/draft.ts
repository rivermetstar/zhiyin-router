import type { Analysis, Contact } from './types.ts'
import { findTopics } from './topics.ts'

export function writeDraft(a: Analysis, person: Contact, topics: string[]) {
  const lead = (person.nickname || person.name).trim() + '，'
  const body = a.text
  const shared = person.shared.trim().replace(/[。！?？]+$/u, '')
  const related = shared && findTopics(shared, topics).some(t => topics.includes(t))
  const memory = related && shared.length <= 42 ? '想起我们' + shared.replace(/^我们/, '') + '。' : ''
  const combine = (intro: string) => lead + intro + (body ? '\n' + body : '')
  if (a.intent === '倾诉') return combine('你现在方便听我说几句吗？')
  if (a.intent === '邀约') return lead + body + (/[？?]$|一起|约吗/.test(body) ? '' : (/[。！!]$/.test(body) ? '' : '。') + '你有空吗？')
  if (a.intent === '求助') return combine('有件事想请教你。')
  if (a.intent === '讨论') {
    const perspective = topics.includes('AI 与人') && person.interests.some(t => t.label === '认知科学')
      ? '好奇你会怎么回答这个问题。'
      : topics.includes('AI 与人') && person.interests.some(t => t.label === '创意设计')
        ? '你平时做创作时有这种感觉吗？' : '想听听你的看法。'
    return combine(person.depth === '深入' && memory ? memory : perspective)
  }
  if (a.hasFile) return combine('看到这' + (a.format === '图片' ? '张照片' : '段视频') + '就想到了你。')
  return combine(memory || (a.links.length ? '看到这个，觉得你可能会感兴趣。' : '想跟你分享一下。'))
}
