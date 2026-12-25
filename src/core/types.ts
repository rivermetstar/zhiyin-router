export const PLATFORMS = ['Telegram', 'WhatsApp', 'X', '抖音', '微信'] as const
export type Platform = (typeof PLATFORMS)[number]
export const MODES = ['仅推荐', '半自动', '授权自动'] as const
export type Mode = (typeof MODES)[number]
export const INTENTS = ['讨论', '分享', '邀约', '求助', '倾诉'] as const
export type Intent = (typeof INTENTS)[number]
export const FORMATS = ['文字', '链接', '图片', '视频'] as const
export type Format = (typeof FORMATS)[number]
export const DEPTHS = ['轻松', '深入', '都可以'] as const
export type Depth = (typeof DEPTHS)[number]
export type Scope = 'demo' | 'personal'

export type Channel = {
  platform: Platform
  account: string
  enabled: boolean
  // Only for contacts imported from Telegram. An ID is not a routable phone number.
  telegram?: { userId?: string; pending?: true }
  // Imported X accounts route by stable decimal ID. The handle is a
  // secondary, editable identity hint and can change on X.
  x?: { userId: string; handle?: string; pending?: true }
}
export interface Interest {
  label: string
  level: '长期' | '近期' | '不感兴趣'
  until?: number
}
export interface Contact {
  id: string
  name: string
  nickname: string
  avatar?: number
  relation: string
  shared: string
  question: string
  interests: Interest[]
  intents: Intent[]
  formats: Format[]
  depth: Depth
  channels: Channel[]
  preferred: Platform
  allowed: boolean
  familiar: boolean
  weeklyLimit: number
}
export interface Grant {
  contactId: string
  platform: Platform
  account: string
  topics: string[]
  maxWeekly: number
  expiresAt: number
}
export const ACTIONS = {
  simulated: '模拟发送', automatic: '自动模拟', opened: '已请求打开', copied: '已复制草稿', system: '已请求系统分享',
  rejected: '推荐不合适', skipped: '本次不分享', accepted: '推荐合适', corrected: '已纠正',
  declined: '取消草稿', blocked: '已拦截', pause: '暂停分发', resume: '恢复分发',
  merged: '合并联系人', changed: '更新联系人', created: '新建联系人', imported: '导入联系人',
  removed: '删除联系人', grant: '授权模拟', revoke: '撤销授权', mode: '切换模式',
} as const
export type Action = keyof typeof ACTIONS
export const RESPONSES = ['聊得很深入', '感兴趣', '没兴趣', '未回复'] as const
export type ResponseKind = (typeof RESPONSES)[number]
export interface LogEntry {
  id: string
  time: number
  action: Action
  contactId?: string
  platform?: Platform
  topics?: string[]
  score?: number
  note?: string
  fingerprints?: string[]
  response?: ResponseKind
  respondedAt?: number
  delivery?: '已手动发送' | '没有发送'
}
export interface State {
  scope: Scope
  rev: number
  salt: string
  contacts: Contact[]
  events: LogEntry[]
  grants: Grant[]
  paused: boolean
  mode: Mode
  xPending?: { rows: { id: string; name: string; username?: string }[]; created: number }
}
export interface Media {
  file: File
  url: string
  type: '图片' | '视频'
  tags: string[]
  digest: string
}
export interface Input {
  text: string
  media?: Pick<Media, 'type' | 'tags' | 'digest'>
}
export interface Analysis {
  text: string
  meaning: string
  topics: string[]
  intent: Intent
  emotion: string
  format: Format
  depth: Depth
  risks: string[]
  links: string[]
  fingerprints: string[]
  opaque: boolean
  mediaOnly: boolean
  hasFile: boolean
  art: 'brain' | 'film' | 'hike' | null
}
export interface Match {
  contactId: string
  score: number
  platform: Platform
  reason: string
  topics: string[]
  draft: string
  semanticOnly: boolean
  autoEligible: boolean
}
export interface Results {
  review?: { provider: "DeepSeek" | "ChatGPT" | "手动复核"; focus: string }
  analysis: Analysis
  matches: Match[]
  excluded: Record<string, number>
  model: '本地规则' | 'BGE' | 'BGE + Qwen'
}
export const DAY = 86_400_000
export const uid = () => crypto.randomUUID()
export const unique = <T>(items: T[]) => Array.from(new Set(items))
