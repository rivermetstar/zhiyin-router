import { detectRisks } from '../core/analyze.ts'
import { adapters, prefillIssue, prepareHandoff, telegramChooser, xDestination } from './adapters.ts'

export type QuickPlatform = 'Telegram' | 'WhatsApp' | 'X'
export type QuickTarget = 'choose' | 'direct' | 'inbox' | 'profile' | 'thread' | 'compose'
export type QuickAction = {
  target: QuickTarget
  label: string
  detail: string
  prefilled: boolean
  url?: string
  error?: string
  warnings: string[]
}

// This is an explicit handoff for a user-selected destination, separate from
// simulated recommendations. It never uses an identity or grant from the demo database.
export function quickAction(platform: QuickPlatform, input: string, text: string, include: boolean): QuickAction {
  const account = adapters[platform].normalize(input.trim())
  const draft = text.trim()
  const warnings = detectRisks(draft)
  const canPrefill = Boolean(draft && !warnings.length && include && !prefillIssue(platform, draft))
  const handoff = account ? prepareHandoff('personal', { platform, account, enabled: true }, draft, !!warnings.length, include) : undefined
  const invalid = !!input.trim() && !account
  if (platform !== 'X') {
    const tg = platform === 'Telegram'
    const chooser = canPrefill ? tg ? telegramChooser(draft) : 'https://wa.me/?text=' + encodeURIComponent(draft) : undefined
    const safeChooser = chooser && chooser.length <= 1900 ? chooser : undefined
    const prefilled = handoff?.prefilled ?? Boolean(safeChooser)
    const error = invalid ? tg ? '请核对 Telegram 用户名、个人主页链接或带 + 的国际号码。' : '请使用带 + 的国际号码或只含号码的 wa.me 链接。' : undefined
    return {
      warnings, prefilled, target: account ? 'direct' : 'choose',
      label: account ? prefilled ? '打开指定聊天' : '复制并打开聊天' :
        prefilled ? '在 ' + platform + ' 选人' : '复制并打开网页版',
      detail: account ? tg ? '先核对对方资料。只有允许你发消息的会话才可能预填。' : '只对已注册 WhatsApp 的号码有效。打开后请核对姓名和号码。' :
        prefilled ? tg ? '打开后选「收藏夹 / Saved Messages」试一下，看到草稿就可以退出。' :
          '打开后可以选择与自己的聊天。看到草稿就可以关闭，不用发送。' :
          '在 ' + platform + ' 网页版选人后粘贴。手机也可点「复制」，再切到应用。',
      url: error ? undefined : handoff?.url ?? safeChooser ?? (tg ? 'https://web.telegram.org/' : 'https://web.whatsapp.com/'),
      error,
    }
  }
  const error = invalid ? '请用一对一的会话网址、@用户名、个人主页链接或数字 ID。不能填群聊邀请或帖子。' : undefined
  const target = account ? xDestination(account) : 'inbox'
  const detail = {
    inbox: '进入 X 私信，选择会话后粘贴。首次打开可能需要你在 X 里解锁聊天。',
    profile: '用户名会打开对方主页。点击信封进入私信再粘贴。看不到信封时请检查对方的私信权限。',
    thread: '尝试打开你指定的一对一会话。核对收件人后再粘贴。',
    compose: '用数字 ID 尝试打开私信。若只到收件箱，请自行选人再粘贴。',
  }[target]
  return {
    warnings, prefilled: false, target, detail, error,
    label: target === 'profile' ? '复制并打开 X 主页' : target === 'thread' ? '复制并打开会话' : '复制并打开 X 私信',
    url: error ? undefined : handoff?.url ?? 'https://x.com/i/chat',
  }
}
