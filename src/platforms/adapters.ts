import { parsePhoneNumberFromString } from 'libphonenumber-js/min'
import type { Channel, Contact, Format, Platform, Scope } from '../core/types.ts'

type Adapter = {
  field: string
  hint: string
  description: string
  normalize: (input: string) => string | undefined
  link?: (account: string, draft: string) => string
  supportsDraft: boolean
  formats: Format[]
}

const handle = (s: string) => /^[^\s/\\?#<>]{1,64}$/u.test(s) ? s : undefined
const manual = {
  field: '账号备注', hint: '仅供核对，由你选择会话',
  description: '复制草稿后，在官方客户端自行选择好友。', normalize: handle,
  supportsDraft: false, formats: [] as Format[],
}
const draftQuery = (text: string) => text ? '?text=' + encodeURIComponent(text) : ''
const reserved = /^(share|joinchat|addstickers|addemoji|addstyle|auction|call|botinvite|newbot|socks|proxy|login|setlanguage|confirmphone|iv|bg|giftcode|invoice|contact|addlist|boost|resolve|msg_url|settings|business|addtheme|nft|passport|send|privatepost|msg|auth|web|apps|folder|share_url)$/i
const reservedX = /^(i|home|messages|notifications|intent|hashtag|search|explore|settings|login|logout|compose|tos|privacy|share|jobs|communities|bookmarks|lists|account|oauth|signup|download|help|connect|ads|grok)$/i
const numericX = /^[1-9]\d{0,19}$/

function phoneAccount(value: string) {
  if (!/^\+[\d ()-]{7,30}$/.test(value)) return
  const digits = value.replace(/[ ()+-]/g, '')
  if (!/^[1-9]\d{6,14}$/.test(digits)) return
  const number = parsePhoneNumberFromString('+' + digits)
  if (number?.isPossible() && number.number === '+' + digits) return number.number
}

// Accept explicit private 1:1 conversation links, not arbitrary redirects,
// public compose links, group invitations or join tokens. Never parse X IDs as JS numbers.
export function normalizeX(raw: string): string | undefined {
  const value = raw.trim()
  if (numericX.test(value)) return value
  const chat = value.match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(i\/chat|messages)\/([1-9]\d{0,19}-[1-9]\d{0,19})\/?$/i)
  if (chat) return 'https://x.com/' + chat[1].toLowerCase() + '/' + chat[2]
  const id = value.match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/messages\/compose\?recipient_id=([1-9]\d{0,19})$/i)
  if (id) return id[1]
  const profile = value.match(/^(?:https:\/\/(?:www\.)?(?:x|twitter)\.com\/|@)([a-z0-9_]{1,15})\/?(?:\?(?:s|t)=[\w-]+(?:&(?:s|t)=[\w-]+)?)?$/i)
  if (profile && !reservedX.test(profile[1])) return '@' + profile[1].toLowerCase()
}

export function xDestination(account: string) {
  if (account.startsWith('@')) return 'profile'
  if (numericX.test(account)) return 'compose'
  return 'thread'
}

export function normalizeTelegram(raw: string) {
  const value = raw.trim().replace(/^(?:https:\/\/)?(?:t\.me|telegram\.me)\/([^/?#]+)\/?$/i, '$1')
  if (value.startsWith('+')) return phoneAccount(value)
  const name = value.replace(/^@/, '').toLowerCase()
  return /^[a-z][a-z0-9_]{3,30}[a-z0-9]$/.test(name) && !reserved.test(name) ? name : undefined
}

export function prefillIssue(platform: Platform, text: string) {
  if (/[\ud800-\udfff]/u.test(text)) return '文字中有不完整的字符，请删掉后重新输入。'
  if (platform === 'Telegram' && /^[\s\u200b-\u200f\ufeff\ufffc]*@/u.test(text)) {
    return '以 @ 开头可能触发 Telegram 机器人查询，已关闭预填。粘贴前请核对文字。'
  }
  // The wa.me redirect can replace emoji sequences (including BMP emoji)
  // with U+FFFD. Ordinary ASCII numbers, hashes and plus signs are safe.
  if (platform === 'WhatsApp' && /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\u20e3\ufe0f]/u.test(text)) {
    return 'WhatsApp 链接可能丢失表情，已关闭预填。请复制原文后粘贴。'
  }
}

export function telegramChooser(text: string) {
  // Telegram's web share endpoint drops empty url arguments. Preserve the full
  // plaintext as one editable payload, without appending an unrelated website.
  return prefillIssue('Telegram', text) ? undefined : 'https://t.me/share/url?url=' + encodeURIComponent(text)
}

export const adapters: Record<Platform, Adapter> = {
  Telegram: {
    field: 'Telegram 用户名、链接或国际号码', hint: '@username 或 t.me/username',
    description: '通过 t.me 尝试预填文字。能否写入由对方权限和 Telegram 客户端决定。',
    normalize: normalizeTelegram,
    link: (name, text) => 'https://t.me/' + name + draftQuery(text),
    supportsDraft: true, formats: ['文字', '链接', '视频'],
  },
  WhatsApp: {
    field: '含国家或地区码的手机号', hint: '+86 138 0000 0000',
    description: '用官方 wa.me 打开聊天。需对方已注册 WhatsApp，你在客户端点发送。',
    normalize: value => phoneAccount(value.trim().replace(/^(?:https:\/\/)?wa\.me\/(\d{7,15})\/?$/i, '+$1').replace(/^00/, '+')),
    link: (phone, text) => 'https://wa.me/' + phone.slice(1) + draftQuery(text),
    supportsDraft: true, formats: ['图片', '文字', '视频'],
  },
  X: {
    field: 'X 会话链接、@用户名或数字 ID', hint: '粘贴私信网址，或输入 @用户名',
    description: '会话链接可尝试定位私信。用户名打开个人主页，点信封后粘贴草稿。请核对账号。',
    normalize: normalizeX,
    link: id => id.startsWith('@') ? 'https://x.com/' + id.slice(1) :
      numericX.test(id) ? 'https://x.com/messages/compose?recipient_id=' + id : id,
    supportsDraft: false, formats: ['链接', '文字'],
  },
  抖音: { ...manual, field: '抖音号或备注' },
  微信: { ...manual, field: '微信号或备注' },
}

export function accountKey(c: Channel) {
  return c.platform + '/' + c.account.toLowerCase()
}

export function sameAccount(a: Channel, b: Channel) {
  if (accountKey(a) === accountKey(b)) return true
  if (a.platform !== 'X' || b.platform !== 'X') return false
  const handles = (c: Channel) => c.x?.handle ?? (c.account.startsWith('@') ? c.account.toLowerCase() : undefined)
  return !!handles(a) && handles(a) === handles(b)
}

export function chooseChannel(contact: Contact, format: Format): Channel | undefined {
  const rank = (c: Channel) =>
    (c.platform === contact.preferred ? 8 : 0) +
    (adapters[c.platform].link ? 3 : 0) +
    (adapters[c.platform].formats.includes(format) ? 2 : 0) +
    Number(adapters[c.platform].supportsDraft)
  return contact.channels.filter(c => c.enabled && adapters[c.platform].normalize(c.account) === c.account)
    .sort((a, b) => rank(b) - rank(a))[0]
}

// Link construction never navigates or reports delivery. Only the final user gesture does that.
export function prepareHandoff(scope: Scope, c: Channel, draft: string, sensitive: boolean, includeText: boolean) {
  if (scope !== 'personal') return { kind: 'simulation' as const, prefilled: false, url: undefined }
  const adapter = adapters[c.platform]
  const account = adapter?.normalize(c.account)
  if (!c.enabled || !account || account !== c.account) throw Error('渠道未启用或账号格式有误')
  if (!adapter.link) return { kind: 'manual' as const, prefilled: false, url: undefined }
  const candidate = includeText && !sensitive && !prefillIssue(c.platform, draft) && adapter.supportsDraft
    ? adapter.link(account, draft) : ''
  // Some clients truncate long OS links. Never silently truncate the message.
  const prefilled = Boolean(candidate && candidate.length <= 1900 && draft.trim())
  return { kind: 'link' as const, prefilled, url: prefilled ? candidate : adapter.link(account, '') }
}
