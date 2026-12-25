import { detectRisks } from './analyze.ts'
import { uid } from './types.ts'

export type Notice = {
  id: string; time: number; sender: string; summary: string
  group: '约时间' | '待回复' | '分享内容' | '新提醒' | '已隐藏'
}
const clean = (value: string, limit: number) => value.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ')
  .trim().slice(0, limit).replace(/[\ud800-\udbff]$/, '')

// Incoming notifications never enter the outbound match, AI or dispatch path.
export function notice(title: string, body: string): Notice {
  const time = Date.now()
  const id = uid()
  const raw = clean(title + ' ' + body, 900).normalize('NFKC')
  if (detectRisks(raw).length || /(?:\d[ -]?){4}|验证码|安全码|敏感通知|支付|红包|交易|密码|认证|登录|银行卡|code\b|token\b/i.test(raw)) {
    return { id, time, sender: '多闪', group: '已隐藏', summary: '可能含有敏感信息，请在手机中查看。' }
  }
  if (!body.trim() || /^(通知没有可用预览|你有一条新消息|通知|新消息|Notification|New message)$/i.test(body.trim())) {
    return { id, time, sender: '多闪', group: '已隐藏', summary: '没有可用预览，请在手机中查看。' }
  }
  const sender = clean(title, 30) || '多闪'
  const summary = clean(body.replace(/https?:\/\/\S+|www\.\S+/gi, '［链接］'), 120)
  const group = /周[一二三四五六日末天]|明[天早晚]|后天|几点|有空|今晚|见面|一起|约[吗么吧]|集合|吃饭|[0-9]点/.test(body) ? '约时间' :
    /[?？]|[吗呢么嘛]$|回复|帮我|看看|请问|怎么样|有事/.test(body) ? '待回复' :
    /https?:\/\/|分享|转发|照片|图片|视频|链接|作品|发来/.test(body) ? '分享内容' : '新提醒'
  return { id, time, sender, summary, group }
}
export function addNotice(list: Notice[], item: Notice) {
  const recent = list.filter(old => item.time - old.time < 15 * 60_000)
  if (recent.some(old => old.sender === item.sender && old.summary === item.summary && item.time - old.time < 20_000)) return recent
  return [item, ...recent].slice(0, 30)
}
