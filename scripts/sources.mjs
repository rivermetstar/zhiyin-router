// Manual read-only check. No installed schedules, private API tokens, contacts or logs.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const sources = [
  ['浏览器联系人选择器', 'https://developer.chrome.com/docs/capabilities/web-apis/contact-picker', 'navigator.contacts|contacts.select|properties|top.level|secure context'],
  ['Telegram 分享', 'https://core.telegram.org/api/links.md', 'draft_text|msg_url|share/url|phone_number'],
  ['Telegram 网页登录范围', 'https://core.telegram.org/bots/telegram-login', 'scope|profile|phone_number|contact|bot_access'],
  ['Telegram 通讯录权限', 'https://core.telegram.org/method/contacts.getContacts', 'only users|contacts|hash|authorization'],
  ['Telegram 设备扫码', 'https://core.telegram.org/api/qr-login', 'loginToken|expire|Migrate|exportLoginToken'],
  ['Telegram 应用登记', 'https://core.telegram.org/api/obtaining_api_id', 'api.id|api.hash|testing|flood'],
  ['Telegram API 条款', 'https://core.telegram.org/api/terms', 'consent|AI |privacy|api_id|third.party'],
  ['Telegram Bot API', 'https://core.telegram.org/bots/api.md', 'private chats|business connection|direct messages|botinvite|sendMessage|guest mode'],
  ['Telegram AI 条款', 'https://telegram.org/tos/content-licensing', 'artificial intelligence|AI |licens|consent'],
  ['X Chat 迁移', 'https://docs.x.com/xchat/migrate-from-legacy-dms.md', 'deadline|connected-app|scope|retire|limit'],
  ['X 连接应用', 'https://docs.x.com/xchat/chat-xdk/connected-apps.md', 'connected app|permission|key change|release|group chat'],
  ['X 关注读取', 'https://docs.x.com/x-api/users/get-following.md', 'max_results|pagination_token|following|scope'],
  ['X 个人存档', 'https://help.x.com/en/managing-your-account/accessing-your-x-data', 'archive|request|following|zip file|download'],
  ['X 账号核对', 'https://docs.x.com/x-for-websites/web-intents/overview.md', 'intent/user|user_id|mini.profiles'],
  ['X 登录和撤销', 'https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code.md', 'PKCE|public client|revoke|redirect_uri|token'],
  ['Upload-Post 授权', 'https://docs.upload-post.com/guides/mcp-server-integration/', 'oauth|revoke|register|S256|PKCE|scope'],
  ['Upload-Post 工具权限', 'https://docs.upload-post.com/guides/mcp-tool-permissions', 'list_users|x_read|readOnlyHint|permission'],
  ['Upload-Post 关注读取', 'https://docs.upload-post.com/api/x-reads', 'follows.read|reconnect|following|snapshot|limit'],
  ['Upload-Post 读取额度', 'https://docs.upload-post.com/guides/x-usage-limits', 'allowance|snapshot|quota|free|budget|reading a user'],
  ['X 计价', 'https://docs.x.com/x-api/getting-started/pricing.md', 'chat\\.|DM |follow|read limit'],
  ['X 自动化', 'https://help.x.com/en/rules-and-policies/x-automation', 'direct message|DMs|consent|opt.out|automated'],
  ['WhatsApp 商业政策', 'https://business.whatsapp.com/policy', 'opt.in|template|automation|hour|AI provider'],
  ['WhatsApp 平台条款', 'https://www.whatsapp.com/legal/WhatsApp-Terms-for-WhatsApp-Business-Platform?lang=en', 'effective|AI provider|incorporate|business platform'],
  ['WhatsApp 商业计价', 'https://business.whatsapp.com/products/platform-pricing', 'message|pricing|service window|rates'],
  ['抖音移动分享', 'https://developer.open-douyin.com/docs/resource/zh-CN/dop/ability/opensdk/share/video-create-bind', '私信|分享给|授权|权限|好友'],
  ['抖音主动私信', 'https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/open-capacity/operation/private-account/private-message', '企业|授权|每日|发送|私信'],
  ['抖音私信通知', 'https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/webhooks/event-list', '企业号|im_receive_msg|im.direct_message|接收私信'],
  ['多闪 App Store', 'https://apps.apple.com/cn/app/id1435602536', '多闪|抖音科技|iPhone|通知'],
  ['iOS 蓝牙通知协议', 'https://developer.apple.com/library/archive/documentation/CoreBluetooth/Reference/AppleNotificationCenterServiceSpecification/Specification/Specification.html', 'ANCS|Notification Source|eventflags|AppIdentifier|authorization'],
  ['iOS 通知类别和标记', 'https://developer.apple.com/library/archive/documentation/CoreBluetooth/Reference/AppleNotificationCenterServiceSpecification/Appendix/Appendix.html', 'PreExisting|CategoryID|AppIdentifier|Entertainment|Social'],
  ['Windows 蓝牙客户端', 'https://learn.microsoft.com/en-us/windows/uwp/devices-sensors/gatt-client', 'gatt|valuechanged|bluetoothledevice|characteristic'],
  ['微信移动分享', 'https://developers.weixin.qq.com/doc/oplatform/Mobile_App/Share_and_Favorites/Android.html', 'WXSceneSession|分享|SendMessageToWX'],
  ['微信 JS-SDK', 'https://developers.weixin.qq.com/doc/service/guide/h5/jssdk.html', 'updateAppMessageShareData|分享接口|分享给朋友'],
  ['微信客服', 'https://developer.work.weixin.qq.com/document/path/94677', '48小时|客服消息|接待|发送消息'],
]
const repositories = ['xdevplatform/chat-xdk', 'tdlib/td', 'mtcute/mtcute', 'telegramdesktop/tdesktop', 'grammyjs/grammY', 'gram-js/gramjs',
  'fbsamples/whatsapp-api-examples', 'catamphetamine/libphonenumber-js', 'ngxson/wllama', 'microsoft/onnxruntime',
  'openai/sign-in-with-chatgpt-devkit', 'kewisch/ical.js', 'modelcontextprotocol/typescript-sdk', 'panva/oauth4webapi',
  'gildas-lormeau/zip.js', 'timhutton/twitter-archive-parser', '312arjun/iphone-companion', 'reacher-dev/iphoneToWindows']

const digest = value => createHash('sha256').update(value).digest('hex')
export function semanticFingerprint(text, keywords) {
  const clean = text
    .replace(/<(?:script|style|nav|svg|footer|noscript)\b[^>]*>[\s\S]*?<\/(?:script|style|nav|svg|footer|noscript)>/gi, '\n')
    .replace(/<\/(?:p|h[1-6]|tr|li|div|section|article)>|<br\s*\/?>/gi,'\n').replace(/<[^<>]{1,2048}>/g, ' ')
    .replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g, '&')
  const re = new RegExp(keywords, 'iu')
  const signals = clean.split(/\r?\n/).map(x => x.trim().replace(/\s+/g,' ')).filter(x => x.length > 4 && re.test(x))
  if (!signals.length) throw Error('需手工查看，可能为动态网页、语言切换或访问受限')
  return digest([...new Set(signals)].join('\n'))
}
async function request(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(16000), headers: {
    'User-Agent': 'zhiyin-router-source-review/0.3 (+https://github.com/rivermetstar/zhiyin-router)',
    'Accept-Language': 'en,zh-CN;q=0.8',
  } })
  if (!r.ok) throw Error('HTTP ' + r.status)
  if (new URL(r.url).protocol !== 'https:' || /\/(login|signin)(\/|$)/i.test(new URL(r.url).pathname)) throw Error('需手工登录核对')
  return r
}
async function documentCheck([name, url, words]) {
  const html = await (await request(url)).text()
  return { name, url, hash: semanticFingerprint(html, words), kind: '条款或接口' }
}
async function repoCheck(name) {
  const repo = await (await request('https://api.github.com/repos/' + name)).json()
  const details = { branch: repo.default_branch, pushed: repo.pushed_at, archived: repo.archived, license: repo.license?.spdx_id || '需核对' }
  return { name, url: 'https://github.com/' + name, ...details, hash: digest(JSON.stringify(details)), kind: 'GitHub' }
}
async function main() {
  const base = '.source-check'
  await mkdir(base, { recursive: true })
  const baseline = await readFile(base + '/baseline.json','utf8').then(JSON.parse).catch(e => {
    if (e.code !== 'ENOENT') throw e
    return {}
  })
  const accept = process.argv.includes('--accept')
  const todo = [
    ...sources.map(source => ({ name: source[0], url: source[1], load: () => documentCheck(source) })),
    ...repositories.map(name => ({ name, url: 'https://github.com/' + name, load: () => repoCheck(name) })),
  ]
  const results = []
  const checkedAt = new Date().toISOString()
  async function check() {
    while (todo.length) {
      const job = todo.shift()
      try {
        const row = await job.load()
        const previous = baseline[row.name]
        const status = !previous ? '首次检查' : previous.hash !== row.hash ? '有变动，待复核' : '未变'
        results.push({ ...row, status, previous: previous?.hash })
        if (accept) baseline[row.name] = row
      } catch (e) {
        results.push({ name: job.name, url: job.url, status: '未能自动核对', note: String(e.message).slice(0,120) })
      }
    }
  }
  await Promise.all([check(),check(),check()])
  results.sort((a,b) => a.name.localeCompare(b.name, 'zh'))
  for (const r of results) if (r.status !== '未变') console.log(r.status, r.name, r.note || '', r.archived ? '已归档' : '')
  const report = JSON.stringify({ checkedAt, results },null,2) + '\n'
  await writeFile(base + '/latest.json', report)
  await writeFile(base + '/' + checkedAt.replace(/[:.]/g,'-') + '.json', report)
  if (accept) await writeFile(base + '/baseline.json', JSON.stringify(baseline,null,2) + '\n')
  const unavailable = results.filter(r => r.status === '未能自动核对').length
  console.log('检查', results.length, '项，需人工打开', unavailable, '项。详见', base + '/latest.json')
  if (unavailable === results.length) process.exitCode = 1
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
