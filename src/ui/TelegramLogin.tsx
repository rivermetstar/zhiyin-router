import { useEffect, useRef, useState } from 'react'
import { QrCode, LockKeyhole, ShieldCheck } from 'lucide-react'
import type { TelegramStatus } from '../../server/telegram.ts'
import type { TelegramRow } from '../platforms/telegram-import.ts'
import { InlineError } from './primitives.tsx'

export const onDesktop = location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname)
export const devicesNote = '请在 Telegram 的「设置 → 设备」中检查并结束本次 Zhiyin Router 登录。'

export async function desktopEnabled() {
  if (!onDesktop) return false
  try {
    const response = await fetch('/api/telegram/status', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3500) })
    return response.ok && (await response.json()).available === true
  } catch { return false }
}

type Reply = { id?: string; rows?: TelegramRow[]; error?: string; checkDevices?: boolean } & Partial<TelegramStatus>
async function request(action: 'start' | 'poll' | 'read' | 'cancel', id?: string): Promise<Reply> {
  if (!onDesktop) throw Error()
  const response = await fetch('/api/telegram/' + action, {
    method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'omit',
    keepalive: action === 'cancel', signal: AbortSignal.timeout(action === 'read' ? 32_000 : 10_000),
    headers: { 'Content-Type': 'application/json', 'X-Zhiyin-Action': 'telegram-import' },
    body: JSON.stringify({ id, consent: action === 'start' || action === 'read' }),
  })
  const data = await response.json()
  if (!response.ok && !data.error) throw Error()
  return data
}

export function TelegramLogin({ personal, unlock, done, change }: {
  personal: boolean; unlock: () => void; done: (rows: TelegramRow[], warning: boolean) => void; change: () => void
}) {
  const [phase, setPhase] = useState<TelegramStatus>()
  const [error, fail] = useState('')
  const [agree, consent] = useState(false)
  const [now, tick] = useState(Date.now)
  const active = useRef<string | undefined>(undefined)
  const sequence = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const reset = () => {
    sequence.current++
    clearTimeout(timer.current)
    const id = active.current
    active.current = undefined
    return id
  }
  useEffect(() => {
    const leave = () => {
      const id = reset()
      if (id) void request('cancel', id).catch(() => {})
    }
    const hide = () => { leave(); setPhase(undefined); consent(false) }
    window.addEventListener('pagehide', hide)
    return () => { window.removeEventListener('pagehide', hide); leave() }
  }, [])
  useEffect(() => {
    if (phase?.phase !== 'qr') return
    const clock = window.setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(clock)
  }, [phase?.phase])

  const cancel = async (reason = '') => {
    const id = reset()
    const seq = sequence.current
    consent(false)
    if (id) {
      setPhase({ phase: 'closing' })
      const res = await request('cancel', id).catch(() => ({ checkDevices: true }))
      if (seq !== sequence.current) return
      if (res.checkDevices) reason += devicesNote
    }
    fail(reason)
    setPhase(undefined)
  }
  function stop(response: Reply) {
    reset()
    consent(false)
    setPhase(undefined)
    fail((response.error ?? '未能连接。') + (response.checkDevices ? devicesNote : ''))
  }
  const poll = async (id: string, seq: number) => {
    try {
      const response = await request('poll', id)
      if (seq !== sequence.current) return
      if (response.error) { stop(response); return }
      if (!response.phase || (response.phase === 'qr' && !response.image?.startsWith('data:image/gif;base64,'))) throw Error()
      setPhase(response as TelegramStatus)
      tick(Date.now())
      timer.current = window.setTimeout(() => void poll(id, seq), 900)
    } catch { if (seq === sequence.current) void cancel('本机连接已中断。') }
  }
  const begin = async () => {
    if (!personal || !agree || phase) return
    const seq = ++sequence.current
    setPhase({ phase: 'waiting' }); fail('')
    try {
      const response = await request('start')
      if (seq !== sequence.current) {
        if (response.id) void request('cancel', response.id).catch(() => {})
        return
      }
      if (!response.id) { stop(response); return }
      active.current = response.id
      void poll(response.id, seq)
    } catch { if (seq === sequence.current) void cancel('无法连接本机桌面服务。') }
  }
  const read = async () => {
    const id = active.current
    if (!personal || !id || phase?.phase !== 'confirm') return
    const seq = ++sequence.current
    clearTimeout(timer.current)
    setPhase({ phase: 'reading' })
    try {
      const response = await request('read', id)
      if (seq !== sequence.current) return
      if (!response.rows) { stop(response); return }
      reset()
      setPhase(undefined); consent(false)
      done(response.rows, !!response.checkDevices)
    } catch { if (seq === sequence.current) void cancel('读取已中断。') }
  }
  const qr = phase?.phase === 'qr' && (phase.expires - now) > 0 ? phase : undefined
  return <section className="card tg-login">
    <h2 className="row"><QrCode/>用手机扫码登录</h2>
    {!phase ? <>
      <p className="note">扫码会将这台电脑登录为一台 Telegram 新设备，拥有完整会话权限。请只在自己的电脑上操作。</p>
      <p className="note with-icon"><ShieldCheck/>核对账号并确认后，知音路由只读取联系人，随后请求退出。不读取聊天记录，不发消息。</p>
      {personal ? <>
        <label className="check"><input type="checkbox" checked={agree} onChange={e => consent(e.target.checked)}/>我了解设备登录的权限，同意临时登录</label>
        <button className="primary wide" disabled={!agree} onClick={begin}>获取登录二维码</button>
      </> : <button className="primary wide" onClick={unlock}><LockKeyhole/>先解锁个人空间</button>}
      <InlineError message={error}/>
      <button className="text-btn" onClick={change}>改用联系人文件</button>
    </> : <>
      {qr ? <div className="tg-qr">
        <p className="note">在手机 Telegram 中打开「设置 → 设备 → 连接桌面设备」，扫描下方二维码。</p>
        <img alt="限本人扫描的临时 Telegram 登录二维码" draggable="false" src={qr.image}/>
        <small>{Math.ceil((qr.expires - now) / 1000)} 秒后刷新 · 不要分享或截屏</small>
      </div> : phase.phase === 'confirm' ? <>
        <p className="note">已登录 · {phase.account}。请核对是否为自己的账号，45 秒内确认。</p>
        <button className="primary wide" onClick={read}>确认读取联系人并退出登录</button>
      </> : <p className="note" role="status">{phase.phase === 'closing' ? '正在结束本次连接…' :
        phase.phase === 'reading' ? '正在读取联系人并退出登录…' : phase.phase === 'scanned' ? '已扫码，正在核对账号…' : '等待 Telegram 返回登录二维码…'}</p>}
      <button className="secondary wide" disabled={phase.phase === 'closing'} onClick={() => cancel()}>取消并断开</button>
    </>}
  </section>
}
