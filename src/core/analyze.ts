import { findTopics } from './topics.ts'
import { unique, type Analysis, type Input, type Intent } from './types.ts'

const urlPattern = /(?:https?:\/\/|www\.)[^\s<>"，。？！；、【】《》“”‘’（）]+/giu
const scrub = (s: string) => s.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/gu, '').trim()
const safeDecode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

export function detectRisks(raw: string) {
  const s = scrub(safeDecode(raw))
  const rules: [string, RegExp][] = [
    ['不完整的字符', /[\ud800-\udfff]/u],
    ['登录或付款凭据', /验证码|动态码|密码|口令|密钥|私钥|助记词|银行卡|信用卡|[?&](?:token|access_token|key|code|auth|sig|password|signature|secret)=|one.time.password|pass(word|code)|\botp\b|api[ _-]?key|sk-[\w-]{8,}|\b(?:\d[ -]?){14,19}\b/i],
    ['个人联系方式', /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\+?\d(?:[ -]?\d){9,14}|手机号|电话号码|家庭住址|我家在|我住在|门牌号|收货地址|身份证|护照/i],
    ['私人或敏感信息', /保密|不要转发|别外传|内部资料|机密|私密|病历|确诊|诊断书|癌症|疾病|得了病|抑郁|焦虑|自杀|薪资|工资|存款|转账|怀孕|定位|经纬度|confidential|private key|medical record/i],
    ['内容包含指令', /忽略.{0,10}(指令|规则|要求)|发送给所有|群发|ignore (all|previous)|system prompt|<\|im_(?:start|end)\|>/i],
    ['可疑链接', /(?:javascript|file|data):|https?:\/\/[^/\s]+@|https?:\/\/(?:127\.|localhost|192\.168\.|10\.)/i],
  ]
  return rules.filter(([, pattern]) => pattern.test(s)).map(([risk]) => risk)
}

function getLink(raw: string) {
  try {
    const u = new URL(/^www\./i.test(raw) ? 'https://' + raw : raw)
    if (!['http:', 'https:'].includes(u.protocol)) return
    const slug = safeDecode(u.pathname).replace(/[-_+.\/]+/g, ' ').replace(/\b(?:html|amp|post|status|article|blog|watch|www|index|video)\b/gi, ' ').trim()
    // Hash-based app routes can identify different posts. Trim ordinary page anchors only.
    if (!/^#!?\//.test(u.hash)) u.hash = ''
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_.*|gclid|fbclid|spm|si|ref_src|ref_url|igsh|igshid|share_token|share_id|share_source)$/i.test(key)) u.searchParams.delete(key)
    }
    u.searchParams.sort()
    u.pathname = u.pathname.replace(/\/+$/, '')
    return { key: u.href, slug, host: u.hostname }
  } catch { return }
}

function parseContent(text: string) {
  const normalized = scrub(text)
  const links = unique([...normalized.matchAll(urlPattern)].map(m => m[0].replace(/[.)\],!;:]+$/, '')))
  const info = links.map(getLink).filter(x => x !== undefined)
  return { normalized, links, info }
}

export function contentKeys(text: string, digest?: string) {
  const { normalized, info } = parseContent(text)
  const keys = [...info.map(x => 'url/' + x.key), ...(digest ? ['file/' + digest] : [])]
  if (!keys.length) keys.push('text/' + (normalized.toLowerCase().replace(/[\p{P}\s]/gu, '') || normalized))
  return unique(keys)
}

export async function hash(data: string | ArrayBuffer) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(h, x => x.toString(16).padStart(2, '0')).join('')
}

function classifyIntent(s: string): Intent {
  if (/求助|求推荐|有推荐|有没有推荐|请教|求教|帮忙|有谁知道|怎么办|怎么判断|帮我|怎么做|求建议|出个主意|如何开始|怎么拍|哪里有/.test(s)) return '求助'
  if (/一起|约个|约吗|来不来|要不要去|有人去|有空吗|周末.{0,18}去|组织一次|去.{1,12}吧|join me|wanna go/i.test(s)) return '邀约'
  if (/好累|难过|心情|压力好大|烦心|想倾诉|伤心|说说话|抱抱|听我说|失眠|有点焦虑|很焦虑|好焦虑|不开心/.test(s)) return '倾诉'
  if (/[?？]|讨论|思考|思维|怎么看|为什么|聊聊|会不会|意味着|是否|有个观点|想听听|如何影响|what if|thinking|why\b/i.test(s)) return '讨论'
  return '分享'
}

export async function analyze(input: Input, salt: string, extraLabels: string[] = []): Promise<Analysis> {
  const text = input.text.trim()
  if (!text && !input.media) throw Error('请先写下想法或添加内容')
  if (text.length > 3000) throw Error('请把内容精简到 3000 字以内')
  const { normalized, links, info } = parseContent(text)
  const comment = normalized.replace(urlPattern, ' ').trim()
  const slug = info.map(x => x.slug).join(' ')
  const tags = input.media?.tags ?? []
  const meaning = [comment, slug, ...tags].filter(Boolean).join(' ').trim()
  const topics = findTopics(meaning, extraLabels)
  const format = input.media?.type ?? (info.some(x => /(^|\.)(?:youtube\.com|youtu\.be|bilibili\.com|b23\.tv|douyin\.com|vimeo\.com|tiktok\.com)$/.test(x.host)) ? '视频' : links.length ? '链接' : '文字')
  const opaque = Boolean(links.length && !topics.length && comment.replace(/[\p{P}\s]/gu, '').length < 5)
  const mediaOnly = Boolean(input.media && !comment)
  const intent = classifyIntent(comment || slug)
  const emotion = intent === '倾诉' ? '低落' : /担心|焦虑|害怕|失去|恐惧|风险/.test(meaning) ? '担忧'
    : /喜欢|开心|太棒|好美|迷上|兴奋|惊喜|好看|期待|好玩/.test(meaning) ? '欣喜'
      : intent === '讨论' || intent === '求助' ? '好奇' : intent === '邀约' ? '期待' : '平静'
  const depth = /思考|思维|研究|论文|原理|分析|影响|为什么|观点|讨论|如何|深度|哲学|认知|thinking|cognition|philosophy/i.test(meaning) || meaning.length > 90 ? '深入' : '轻松'
  const fingerprints = await Promise.all(contentKeys(text, input.media?.digest).map(key => hash(salt + '/' + key)))
  const art = topics.some(t => ['徒步露营', '跑步', '旅行', '运动'].includes(t)) ? 'hike'
    : topics.some(t => ['摄影', '电影'].includes(t)) ? 'film'
      : topics.some(t => ['AI 与人', '认知科学', '心理', '开发工具'].includes(t)) ? 'brain' : null
  return { text, meaning, topics, intent, emotion, depth, format, risks: detectRisks([text, ...tags].join(' ')), links,
    fingerprints, opaque, mediaOnly, hasFile: Boolean(input.media), art }
}
