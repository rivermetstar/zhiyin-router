import type { Contact, Depth, Format, Intent, Platform, Scope, State } from '../core/types.ts'
import { DAY, uid } from '../core/types.ts'

export const ideas = [
  ['如果 AI 替我们思考，人还需要学会提问吗？', '周末去山里徒步，找个地方看日落吧', '最近迷上了用胶片记录城市里的光影'],
  ['大模型会让我们更有创造力，还是越来越像彼此？', '想在海边跑完第一个十公里，有人一起吗？', '周末有一场街头摄影展，想一起去看看吗？'],
  ['为什么有些童年记忆会越想越不真实？', '想找条风景好的露营路线，有推荐吗？', '胶片相机怎么拍出夜晚霓虹灯的层次感？'],
]
export const artwork = ['brain', 'hike', 'film'] as const

function friend(avatar: number, name: string, relation: string, shared: string, question: string,
  labels: string[], intents: Intent[], formats: Format[], depth: Depth, channels: Platform[]): Contact {
  const id = 'demo-' + avatar
  return {
    id, avatar, name, nickname: name.length > 2 ? name.slice(1) : name, relation, shared, question,
    interests: labels.map(label => ({ label, level: '长期' })),
    intents, formats, depth, preferred: channels[0], allowed: true, familiar: true, weeklyLimit: 3,
    channels: channels.map(platform => ({
      platform, enabled: true,
      account: platform === 'Telegram' ? 'sample_friend_' + avatar
        : platform === 'WhatsApp' ? '+1202555010' + avatar
        : platform === 'X' ? '990000000' + avatar : '示例' + name,
    })),
  }
}

export function createState(scope: Scope = 'demo', now = Date.now()): State {
  const contacts: Contact[] = scope === 'personal' ? [] : [
    friend(0, '林知夏', '大学同学', '在读书会聊过机器能不能真正理解人', 'AI 如何改变人的思考、提问和学习能力',
      ['认知科学', 'AI 与人', '教育'], ['讨论', '求助'], ['文字', '链接'], '深入', ['Telegram', 'WhatsApp']),
    friend(1, '陈屿', '创作搭档', '一起做过一次人机共创实验', 'AI 工具会怎样影响创意和独立思考',
      ['AI 与人', '创意设计'], ['讨论', '分享'], ['链接', '视频'], '都可以', ['X', 'Telegram']),
    friend(2, '许言溪', '徒步搭子', '一起走过山海步道', '周末去哪条山路看日落、露营',
      ['徒步露营', '旅行'], ['邀约', '求助', '分享'], ['文字', '图片', '视频'], '轻松', ['WhatsApp', 'Telegram']),
    friend(3, '周亦安', '摄影搭档', '一起在老城区扫过街', '如何用胶片捕捉城市的光影和街头生活',
      ['摄影', '建筑'], ['分享', '邀约', '讨论', '求助'], ['图片', '文字', '链接'], '都可以', ['X', 'WhatsApp']),
    friend(4, '苏棠', '读书会朋友', '每月交换书单', '记忆怎样塑造一个人，文学怎么描写情绪',
      ['文学', '心理', '电影'], ['倾诉', '分享', '讨论'], ['文字', '链接'], '深入', ['Telegram', '微信']),
    friend(5, '陆弈', '前同事', '一起调过开源项目的性能', '怎么让模型推理更快、更省显存',
      ['开发工具', '数码硬件'], ['求助', '分享', '讨论'], ['链接', '文字'], '深入', ['Telegram', 'X']),
    friend(6, '乔安', '乐迷朋友', '一起听过海边音乐节', '独立乐队的现场编曲和耳机听感',
      ['音乐', '电影'], ['分享', '邀约'], ['视频', '链接'], '轻松', ['WhatsApp', '抖音']),
    friend(7, '何远', '老朋友', '一起学过手冲咖啡', '小店里的咖啡风味和当地美食',
      ['咖啡', '美食'], ['邀约', '分享', '求助'], ['图片', '文字'], '轻松', ['WhatsApp', '微信']),
    friend(8, '叶晴', '跑友', '一起跑过环岛路', '如何开始轻松越野跑和半马训练',
      ['跑步', '运动'], ['邀约', '求助'], ['文字', '视频'], '轻松', ['Telegram', 'WhatsApp']),
  ]
  if (contacts.length) {
    contacts[5].interests.push({ label: 'AI 与人', level: '不感兴趣' })
    contacts[8].interests.push({ label: '徒步露营', level: '近期', until: now + 14 * DAY })
    contacts[4].interests.push({ label: '摄影', level: '近期', until: now + 8 * DAY })
    contacts[7].familiar = false
  }
  return { scope, rev: 0, salt: uid(), contacts, events: [], grants: [], paused: false, mode: '半自动' }
}
