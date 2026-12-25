import { randomBytes } from 'node:crypto'
import { readFile, lstat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { json } from './review.ts'
import type { TelegramRow } from '../src/platforms/telegram-import.ts'

type Progress = { phase: 'qr'; image: string; expires: number } | { phase: 'scanned' }
export type TelegramStatus = Progress | { phase: 'waiting' | 'reading' | 'closing' } |
  { phase: 'confirm'; account: string } | { phase: 'failed'; error: string; checkDevices: boolean }
export type TelegramCredentials = { apiId: number; apiHash: string }
export interface TelegramPort {
  login(signal: AbortSignal, update: (status: Progress) => void): Promise<string>
  contacts(): Promise<TelegramRow[]>
  logout(): Promise<void>
  destroy(): Promise<void>
}

export function parseCredentials(id: unknown, hash: unknown): TelegramCredentials | undefined {
  if ((typeof id === 'string' || typeof id === 'number') && /^[1-9]\d{0,9}$/.test(String(id)) &&
      Number(id) <= 2147483647 && typeof hash === 'string' && /^[a-f\d]{32}$/i.test(hash)) {
    return { apiId: Number(id), apiHash: hash }
  }
}

async function configured() {
  if (process.env.ZHIYIN_TEST === 'true') return
  const { ZHIYIN_TG_API_ID: id, ZHIYIN_TG_API_HASH: hash } = process.env
  if (id || hash) return parseCredentials(id, hash)
  try {
    const path = join(homedir(), '.config', 'zhiyin', 'telegram.json')
    const info = await lstat(path)
    if (!info.isFile() || info.size > 1024 || (process.platform !== 'win32' &&
      ((info.mode & 0o077) || info.uid !== process.getuid?.()))) return
    const saved = JSON.parse(await readFile(path, 'utf8'))
    return parseCredentials(saved.apiId, saved.apiHash)
  } catch { return }
}

const rpcText = (e: unknown) => typeof e === 'object' && e && 'text' in e && typeof e.text === 'string' ? e.text : ''
function explainFailure(e: unknown) {
  const code = rpcText(e)
  if (code === 'SESSION_PASSWORD_NEEDED') return '账号开启了两步验证。本版不收取 Telegram 密码，请改用联系人文件。'
  if (code.startsWith('FLOOD_WAIT')) return 'Telegram 暂时限制了请求，请稍后再试或改用联系人文件。'
  if (code.startsWith('API_ID_')) return 'Telegram 拒绝了此应用的配置，请联系发行方或改用联系人文件。'
  return '未能完成 Telegram 连接，请检查网络或改用联系人文件。'
}

async function bounded<T>(pending: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error('timeout')), ms)
    })])
  } finally { clearTimeout(timer) }
}

// One ephemeral client and a single-use capability. There is deliberately no
// general MTProto endpoint, automatic reading on login, or persistent session.
class Session {
  readonly id = randomBytes(32).toString('base64url')
  status: TelegramStatus = { phase: 'waiting' }
  aborted = false
  private readonly port: TelegramPort
  private readonly controller = new AbortController()
  private attempted = false
  private closing?: Promise<boolean>
  private timer?: ReturnType<typeof setTimeout>
  private readonly expire: () => void

  constructor(port: TelegramPort, expire: () => void) {
    this.port = port
    this.expire = expire
  }
  private deadline(ms: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(this.expire, ms)
    this.timer.unref()
  }
  async start(ms: number) {
    this.deadline(ms)
    try {
      const account = await this.port.login(this.controller.signal, status => {
        if (this.closing) return
        this.attempted = true
        this.status = status
      })
      if (this.closing) return
      this.attempted = true
      this.status = { phase: 'confirm', account }
      this.deadline(Math.min(45_000, ms))
    } catch (e) {
      if (this.closing) return
      const checkDevices = await this.close()
      if (this.aborted) return
      this.status = { phase: 'failed', error: explainFailure(e), checkDevices }
      this.deadline(15_000)
    }
  }
  async read() {
    this.status = { phase: 'reading' }
    let rows: TelegramRow[] | undefined
    try { rows = await bounded(this.port.contacts(), 20_000) } catch { /* fail closed */ }
    const checkDevices = await this.close()
    if (this.aborted) return json({ error: '读取已取消或超时。', checkDevices }, 410)
    if (!rows) return json({ error: '未能读取联系人，请稍后重试或改用联系人文件。', checkDevices }, 502)
    return json({ rows, checkDevices })
  }
  close(cancel = false) {
    clearTimeout(this.timer)
    if (cancel) this.aborted = true
    if (!this.closing) {
      this.status = { phase: 'closing' }
      this.closing = this.finish()
    }
    return this.closing
  }
  private async finish() {
    this.controller.abort()
    let checkDevices = false
    // Also cover cancellation between the scan and the get-self response.
    if (this.attempted) {
      try { await bounded(this.port.logout(), 4000) }
      catch (e) { checkDevices = rpcText(e) !== 'AUTH_KEY_UNREGISTERED' }
    }
    try { await bounded(this.port.destroy(), 2500) } catch { checkDevices = true }
    return checkDevices
  }
}

type Factory = (credentials: TelegramCredentials) => Promise<TelegramPort>
async function desktopPort(credentials: TelegramCredentials): Promise<TelegramPort> {
  const url = new URL('../local-runtime/telegram.mjs', import.meta.url)
  const { createTelegramPort } = await import(/* @vite-ignore */ url.href)
  return createTelegramPort(credentials)
}

export function makeTelegramService(
  credentials = configured, factory: Factory = desktopPort, lifetime = 120_000,
) {
  let current: Session | undefined
  let opening = false
  const attempts: number[] = []
  async function release(session: Session) {
    const checkDevices = await session.close(true)
    if (current === session) current = undefined
    return checkDevices
  }
  async function endpoint(req: Request) {
    const path = new URL(req.url).pathname
    if (path === '/api/telegram/status' && req.method === 'GET') return json({ available: !!await credentials() })
    if (req.method !== 'POST') return json({ error: '请求方式不支持' }, 405)
    if (req.headers.get('x-zhiyin-action') !== 'telegram-import' ||
      !/^application\/json(?:;|$)/i.test(req.headers.get('content-type') ?? '')) return json({ error: '请求被拒绝' }, 403)
    if (!/^\d{1,3}$/.test(req.headers.get('content-length') ?? '')) return json({ error: '请求大小无效' }, 413)
    let input
    try { input = await req.json() } catch { return json({ error: '请求格式错误' }, 400) }
    if (path === '/api/telegram/start') {
      if (input?.consent !== true) return json({ error: '请先同意临时登录。' }, 403)
      if (opening || current) return json({ error: '已有登录在进行，请先取消或等两分钟再试。' }, 409)
      const now = Date.now()
      while (attempts.length && now - attempts[0] > 60_000) attempts.shift()
      if (attempts.length >= 5) return json({ error: '尝试次数较多，请稍后再试。' }, 429)
      opening = true
      try {
        const keys = await credentials()
        if (!keys) return json({ error: '此安装未启用扫码登录，请使用联系人文件。' }, 503)
        attempts.push(now)
        const port = await factory(keys)
        const session: Session = new Session(port, () => { void release(session) })
        current = session
        void session.start(lifetime)
        return json({ id: session.id })
      } catch { return json({ error: '无法启动 Telegram 连接，请使用联系人文件。' }, 503) }
      finally { opening = false }
    }
    const active = current
    if (!active || active.id !== input?.id) return json({ error: '登录已结束或过期。', checkDevices: true }, 410)
    if (path === '/api/telegram/cancel') return json({ checkDevices: await release(active) })
    if (path === '/api/telegram/poll') {
      const state = active.status
      if (state.phase === 'failed') await release(active)
      if (state.phase === 'qr' && state.expires <= Date.now()) return json({ phase: 'waiting' })
      return json(state)
    }
    if (path === '/api/telegram/read') {
      if (active.status.phase !== 'confirm' || input?.consent !== true) return json({ error: '请先确认账号和读取权限。' }, 403)
      try { return await active.read() }
      finally { if (current === active) current = undefined }
    }
    return json({ error: '请求路径无效' }, 404)
  }
  return { endpoint, stop: async () => { if (current) await release(current) } }
}

export const telegramService = makeTelegramService()
