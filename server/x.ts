import { randomBytes } from 'node:crypto'
import { json } from './review.ts'

export type XMode = 'uploadpost' | 'direct'
export type XRow = { id: string; username?: string; name?: string }
export type XIdentity = { index: number; handle: string }
export type XSettings = { mode: XMode; redirect: string; state: string; clientId?: string; signal: AbortSignal }
export type XPage = {
  rows: XRow[]; more: boolean; skipped: number; cost?: number
  source: 'snapshot' | 'cache' | 'live'; asOf?: string
  pages?: number; stopped?: 'budget' | 'rate' | 'snapshot' | 'interrupted' | 'safety'
}
export type XPort = {
  authorize(): Promise<string>
  identify(params: URLSearchParams): Promise<XIdentity[]>
  read(index: number, limit: number | 'all', progress?: (n: number) => void): Promise<XPage>
  close(): Promise<boolean>
}
type Stage = { phase: 'waiting' | 'authorizing' | 'closing' } | { phase: 'reading'; count: number } |
  { phase: 'confirm'; accounts: XIdentity[] } |
  { phase: 'failed'; error: string; checkAccess: boolean }
type Factory = (settings: XSettings) => Promise<XPort>

const random = () => randomBytes(32).toString('base64url')
const cookie = 'zhiyin_x_browser'
const lifetime = 300_000
const standard = () => process.env.ZHIYIN_TEST !== 'true'
function publicClientId() {
  const value = process.env.ZHIYIN_X_CLIENT_ID
  return value && /^[a-z0-9._-]{8,170}$/i.test(value) ? value : undefined
}
async function desktop(settings: XSettings): Promise<XPort> {
  const url = new URL('../local-runtime/x.mjs', import.meta.url)
  const { createXPort } = await import(/* @vite-ignore */ url.href)
  return createXPort(settings)
}

function explain(e: unknown) {
  switch (e instanceof Error && e.message) {
    case 'denied': return '你取消了授权，未读取关注名单。'
    case 'reconnect': return '没有可读取的 X 账号。请先在 Upload-Post 中连接或重新授权 X。'
    case 'budget': return '读取额度不足或套餐付款待处理，已停止。请检查额度或使用关注文件。'
    case 'rate': return '平台暂时限制了请求次数。请稍后再试或使用关注文件。'
    case 'over-limit': return '平台返回的数量超出你的选择，已丢弃结果。'
    case 'scope': return '返回的权限超出了申请范围，已停止。'
    default: return '平台连接未完成。请检查授权与网络，或改用 X 关注文件。'
  }
}

function redirectBack(success: boolean) {
  return new Response(null, { status: 303, headers: {
    Location: '/api/x/' + (success ? 'done' : 'stopped'),
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Set-Cookie': cookie + '=; Path=/api/x/; HttpOnly; SameSite=Lax; Max-Age=0',
  } })
}
const note = (text: string, status = 200) => new Response(text, {
  status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
})

class Pending {
  readonly id = random()
  readonly binding = random()
  readonly state = random()
  readonly controller = new AbortController()
  readonly redirect: string
  readonly mode: XMode
  stage: Stage = { phase: 'waiting' }
  port?: XPort
  cancelled = false
  private closing?: Promise<boolean>
  private alarm?: ReturnType<typeof setTimeout>
  private expire: () => void

  constructor(mode: XMode, origin: string, expire: () => void) {
    this.mode = mode
    this.redirect = origin + '/api/x/callback/' + mode
    this.expire = expire
  }
  schedule(ms: number) {
    clearTimeout(this.alarm)
    this.alarm = setTimeout(this.expire, ms)
    this.alarm.unref()
  }
  close(cancel = false) {
    clearTimeout(this.alarm)
    if (cancel) this.cancelled = true
    if (!this.closing) {
      this.stage = { phase: 'closing' }
      this.controller.abort()
      this.closing = this.revoke()
    }
    return this.closing
  }
  private async revoke() {
    if (!this.port) return true
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([this.port.close(), new Promise<boolean>(resolve => {
        timeout = setTimeout(() => resolve(false), 6500)
      })])
    } catch { return false }
    finally { clearTimeout(timeout); this.port = undefined }
  }
  async callback(params: URLSearchParams) {
    this.stage = { phase: 'authorizing' }
    try {
      if (params.has('error')) throw Error('denied')
      if (params.getAll('code').length !== 1 || !params.get('code')) throw Error('callback')
      const accounts = await this.port!.identify(params)
      if (this.cancelled) return false
      if (!accounts.length) throw Error('reconnect')
      this.stage = { phase: 'confirm', accounts }
      return true
    } catch (e) {
      const checkAccess = !await this.close()
      if (!this.cancelled) {
        this.stage = { phase: 'failed', error: explain(e), checkAccess }
        this.schedule(20_000)
      }
      return false
    }
  }
  async read(index: number, limit: number | 'all') {
    this.stage = { phase: 'reading', count: 0 }
    let page: XPage | undefined
    let failure: unknown
    try {
      page = await this.port!.read(index, limit, count => {
        if (this.stage.phase === 'reading') this.stage = { phase: 'reading', count }
      })
    } catch (e) { failure = e }
    const checkAccess = !await this.close()
    if (this.cancelled) return json({ error: '读取已取消，结果已丢弃。', checkAccess }, 410)
    if (!page) return json({ error: explain(failure), checkAccess }, 502)
    return json({ page, checkAccess })
  }
}

// Only a browser-bound callback may cross origins. Reads use a separate
// capability, second consent, profile index and a single explicit page limit.
export function makeXService(options: { factory?: Factory; clientId?: string; ttl?: number; enabled?: boolean } = {}) {
  const enabled = options.enabled ?? standard()
  const clientId = enabled ? options.clientId ?? publicClientId() : undefined
  const factory = options.factory ?? desktop
  const attempts: number[] = []
  let current: Pending | undefined
  async function release(flow: Pending) {
    const ok = await flow.close(true)
    if (current === flow) current = undefined
    return ok
  }
  async function endpoint(req: Request) {
    const url = new URL(req.url)
    const path = url.pathname
    if (req.method === 'GET') {
      if (path === '/api/x/status') return json({ uploadpost: enabled, direct: !!clientId })
      if (path === '/api/x/done') return note('已核对账号，请关闭此页，返回知音路由确认读取数量。尚未读取关注名单。')
      if (path === '/api/x/stopped') return note('授权已停止。请关闭此页，返回知音路由查看详情。')
      const flow = current
      if (path.startsWith('/api/x/callback/')) {
        const cookies = req.headers.get('cookie')?.split(';').map(s => s.trim()) ?? []
        if (!flow || flow.stage.phase !== 'waiting' || !flow.port || flow.redirect !== url.origin + path ||
            !cookies.includes(cookie + '=' + flow.binding) || url.searchParams.getAll('state').length !== 1 ||
            url.searchParams.get('state') !== flow.state) {
          return note('本次登录已失效或浏览器不一致。请回到原窗口重新开始。', 400)
        }
        return redirectBack(await flow.callback(url.searchParams))
      }
      return json({ error: '请求方式不支持' }, 405)
    }
    if (req.method !== 'POST' || req.headers.get('x-zhiyin-action') !== 'x-import' ||
        !/^application\/json(?:;|$)/i.test(req.headers.get('content-type') ?? '')) {
      return json({ error: '请求被拒绝' }, 403)
    }
    if (!/^\d{1,3}$/.test(req.headers.get('content-length') ?? '')) return json({ error: '请求大小无效' }, 413)
    let input
    try { input = await req.json() } catch { return json({ error: '请求格式错误' }, 400) }
    if (path === '/api/x/start') {
      const mode = input?.mode
      if (input?.consent !== true || (mode !== 'uploadpost' && mode !== 'direct')) return json({ error: '请先确认授权范围。' }, 403)
      if (!enabled || (mode === 'direct' && !clientId)) return json({ error: '当前安装未配置此通道。' }, 503)
      if (current) return json({ error: '已有连接进行中。请在原窗口断开，或等待五分钟。' }, 409)
      const now = Date.now()
      while (attempts.length && now - attempts[0] > 60000) attempts.shift()
      if (attempts.length >= 5) return json({ error: '尝试次数较多，请稍后再试。' }, 429)
      attempts.push(now)
      const flow: Pending = new Pending(mode, url.origin, () => { void release(flow) })
      current = flow
      flow.schedule(options.ttl ?? lifetime)
      try {
        const port = await factory({ mode, state: flow.state, redirect: flow.redirect,
          clientId: mode === 'direct' ? clientId : undefined, signal: flow.controller.signal })
        if (flow.cancelled) { await port.close(); throw Error('expired') }
        flow.port = port
        const url = new URL(await port.authorize())
        const allowed = mode === 'direct' ? 'https://x.com/i/oauth2/authorize' : 'https://mcp.upload-post.com/authorize'
        if (flow.cancelled || url.origin + url.pathname !== allowed || url.username || url.password ||
            url.searchParams.get('state') !== flow.state || url.searchParams.get('redirect_uri') !== flow.redirect ||
            url.searchParams.get('code_challenge_method') !== 'S256') throw Error('invalid')
        const response = json({ id: flow.id, url: url.href })
        response.headers.set('Set-Cookie', cookie + '=' + flow.binding + '; Path=/api/x/; HttpOnly; SameSite=Lax; Max-Age=300')
        return response
      } catch {
        await release(flow)
        return json({ error: '未能打开官方授权入口。请检查网络，或使用 X 关注文件。' }, 503)
      }
    }
    const flow = current
    if (!flow || flow.id !== input?.id || !flow.redirect.startsWith(url.origin + '/')) {
      return json({ error: '授权已结束或过期。', checkAccess: true }, 410)
    }
    if (path === '/api/x/cancel') return json({ checkAccess: !await release(flow) })
    if (path === '/api/x/poll') {
      const result = flow.stage
      if (result.phase === 'failed') await release(flow)
      return json(result)
    }
    if (path === '/api/x/read') {
      const all = input.limit === 'all' && input.confirmAll === true && flow.mode === 'uploadpost'
      if (input.consent !== true || flow.stage.phase !== 'confirm' ||
          !flow.stage.accounts.some(a => a.index === input.index) ||
          (!all && ![1, 3, 10, 25, 50, 100].includes(input.limit))) return json({ error: '请确认账号、数量和读取额度。' }, 403)
      try { return await flow.read(input.index, input.limit) }
      finally { if (current === flow) current = undefined }
    }
    return json({ error: '请求路径无效' }, 404)
  }
  return { endpoint, stop: async () => { if (current) await release(current) } }
}

export const xService = makeXService()
