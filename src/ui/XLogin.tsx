import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CircleCheck, ExternalLink, LockKeyhole, ShieldCheck } from 'lucide-react'
import type { XIdentity, XMode, XPage } from '../../server/x.ts'
import { onDesktop } from '../platforms/desktop.ts'
import { InlineError, Select } from './primitives.tsx'

export type XStatus = { uploadpost: boolean; direct: boolean }
export async function desktopStatus(): Promise<XStatus> {
  if (onDesktop) try {
    const response = await fetch('/api/x/status', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3500) })
    if (response.ok) {
      const flags = await response.json()
      return { uploadpost: flags.uploadpost === true, direct: flags.direct === true }
    }
  } catch { /* Older desktop versions only support files. */ }
  return { uploadpost: false, direct: false }
}
type Reply = {
  error?: string; checkAccess?: boolean; id?: string; url?: string
  phase?: string; accounts?: XIdentity[]; page?: XPage; count?: number
}
type Phase = 'idle' | 'starting' | 'waiting' | 'authorizing' | 'confirm' | 'reading' | 'closing'
const timeoutText = '连接已过期，请重新登录。'
const disconnected = '连接已中断，未自动重试。请核对平台授权和额度。'
const limits = ['1', '3', '10', '25', '50', '100', '全部关注'] as const
const external = { target: '_blank', rel: 'noopener noreferrer' }
const manage = 'https://app.upload-post.com/manage-users'

async function request(action: 'start' | 'poll' | 'read' | 'cancel', input: object): Promise<Reply> {
  if (!onDesktop) throw Error()
  const response = await fetch('/api/x/' + action, {
    method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Zhiyin-Action': 'x-import' },
    keepalive: action === 'cancel', signal: AbortSignal.timeout(action === 'read' ? 125000 : 18500),
    body: JSON.stringify(input),
  })
  const data = await response.json()
  if (!response.ok && !data.error) throw Error()
  return data
}
async function cancel(id: string) {
  try { return (await request('cancel', { id })).checkAccess !== false }
  catch { return true }
}

export function XAccessNote({ mode }: { mode: XMode }) {
  return <p className="caution" role="alert"><span>未能确认撤销。请在
    <a {...external} href={mode === 'uploadpost' ? 'https://app.upload-post.com/connected-apps' : 'https://x.com/settings/connected_apps'}>
      {mode === 'uploadpost' ? ' Upload-Post 已连接的应用' : ' X 已连接的应用'}</a>中检查并断开本次 Zhiyin Router 授权。</span></p>
}

export function XLogin({ mode, personal, unlock, done, active }: {
  mode: XMode; personal: boolean; unlock: () => void
  done: (page: XPage, check: boolean) => void; active: (busy: boolean) => void
}) {
  const hosted = mode === 'uploadpost'
  const [phase, setPhase] = useState<Phase>('idle')
  const [agree, consent] = useState(false)
  const [approve, authorize] = useState(false)
  const [fallback, link] = useState('')
  const [problem, fail] = useState('')
  const [checkAccess, warn] = useState(false)
  const [accounts, list] = useState<XIdentity[]>([])
  const [index, pick] = useState(0)
  const [limit, count] = useState<(typeof limits)[number]>('1')
  const [collected, progress] = useState(0)
  const all = limit === '全部关注'
  const key = useRef<string>('')
  const generation = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const popup = useRef<Window | null>(null)
  const reset = (error = '', check = false) => {
    generation.current++
    clearTimeout(timer.current)
    key.current = ''
    link(''); list([]); pick(0); count('1'); consent(false); authorize(false); progress(0)
    setPhase('idle'); active(false); fail(error); warn(check)
    try { popup.current?.close() } catch { /* third-party window isolation */ }
    popup.current = null
  }
  useEffect(() => {
    const leave = () => {
      generation.current++
      clearTimeout(timer.current)
      if (key.current) void cancel(key.current)
      key.current = ''
      try { popup.current?.close() } catch { /* already closed */ }
    }
    const hide = () => {
      const connected = !!key.current
      leave()
      reset(connected ? '已离开此页，本次授权已停止。' : '', connected)
    }
    window.addEventListener('pagehide', hide)
    return () => { window.removeEventListener('pagehide', hide); leave() }
  }, [])

  async function stop() {
    const n = ++generation.current
    clearTimeout(timer.current)
    setPhase('closing')
    const check = key.current ? await cancel(key.current) : false
    if (generation.current === n) reset('', check)
  }
  async function poll(n: number) {
    if (n !== generation.current || !key.current) return
    try {
      const next = await request('poll', { id: key.current })
      if (n !== generation.current) return
      if (next.error) return reset(next.error, !!next.checkAccess)
      if (next.phase === 'confirm' && next.accounts?.length) {
        link(''); list(next.accounts); pick(next.accounts[0].index)
        setPhase('confirm')
        return
      }
      if (next.phase === 'authorizing') { setPhase('authorizing'); link('') }
      timer.current = window.setTimeout(() => void poll(n), 1050)
    } catch {
      if (n !== generation.current) return
      const check = await cancel(key.current)
      if (n === generation.current) reset(disconnected, check)
    }
  }

  async function start() {
    if (!personal || !agree || phase !== 'idle' || !onDesktop) return
    const n = ++generation.current
    fail(''); warn(false); active(true); setPhase('starting')
    // Open synchronously from the user gesture. Never give the provider
    // access to the page that holds the unlocked vault.
    let tab: Window | null = null
    try {
      tab = window.open('about:blank', '_blank')
      if (tab) {
        tab.opener = null
        tab.document.title = '知音路由'
        tab.document.body.textContent = '正在打开授权页，请保留知音路由的原窗口…'
      }
    } catch { tab = null }
    popup.current = tab
    try {
      const result = await request('start', { mode, consent: true })
      if (n !== generation.current) {
        if (result.id) void cancel(result.id)
        return
      }
      if (result.error || !result.id || !result.url) return reset(result.error || disconnected)
      key.current = result.id
      const url = new URL(result.url)
      if (url.origin + url.pathname !== (hosted ? 'https://mcp.upload-post.com/authorize' : 'https://x.com/i/oauth2/authorize') ||
          url.username || url.password) throw Error()
      setPhase('waiting')
      if (tab && !tab.closed) tab.location.replace(url.href)
      else link(url.href)
      timer.current = window.setTimeout(() => void poll(n), 850)
    } catch {
      if (n !== generation.current) return
      const check = key.current ? await cancel(key.current) : false
      if (n === generation.current) reset(disconnected, check)
    }
  }

  useEffect(() => {
    if (phase !== 'reading' || !all) return
    const n = generation.current
    const id = key.current
    const check = window.setInterval(async () => {
      try {
        const status = await request('poll', { id })
        if (n === generation.current && status.phase === 'reading' && status.count) progress(status.count)
      } catch { /* A missing local progress update must not trigger another read. */ }
    }, 1700)
    return () => clearInterval(check)
  }, [phase, all])

  async function read() {
    if (phase !== 'confirm' || !key.current || !approve || !personal) return
    const n = ++generation.current
    clearTimeout(timer.current)
    setPhase('reading')
    try {
      const response = await request('read', { id: key.current, index,
        limit: all ? 'all' : Number(limit), confirmAll: all, consent: true })
      if (n !== generation.current) return
      if (response.error || !response.page) return reset(response.error || timeoutText, !!response.checkAccess)
      reset()
      done(response.page, !!response.checkAccess)
    } catch {
      if (n !== generation.current) return
      const check = await cancel(key.current)
      if (n === generation.current) reset(disconnected, check)
    }
  }

  if (phase === 'idle') return <>
    <ol className="tg-steps">
      {hosted ? <li><div><b>用 Upload-Post 连接 X</b><p>首次使用请先在 <a href={manage} {...external}>Upload-Post 绑定 X</a>。已绑定的账号可直接继续。</p></div></li> :
        <li><div><b>在 X 官方页面登录</b><p>只申请用户、帖子与关注关系的读取权限。核对本人资料会使用发行方的 X API 额度。</p></div></li>}
      <li><div><b>核对账号，再决定读几位</b><p>默认读取 1 位。{hosted && '也可选择全部关注，额度不足即停。'}预览后可放弃保存。</p></div></li>
    </ol>
    {hosted && <p className="x-permission"><ShieldCheck/><span>Upload-Post 授权覆盖整个账号，含发布权限。知音路由只核对已连接账号、读取你确认的关注列表，随后请求撤销本次授权。</span></p>}
    {personal ? <>
      <label className="check"><input type="checkbox" checked={agree} onChange={e => consent(e.target.checked)}/>
        {hosted ? '我了解权限范围，同意临时连接并核对 X 账号' : '我同意临时登录并使用 X API 额度核对本人资料'}</label>
      <button className="primary wide" disabled={!agree} onClick={start}>{hosted ? '登录 Upload-Post' : '直接登录 X'}<ArrowUpRight/></button>
    </> : <button className="primary wide" onClick={unlock}><LockKeyhole/>打开个人空间并连接</button>}
    <InlineError message={problem}/>
    {checkAccess && <XAccessNote mode={mode}/>}
  </>

  return <div className="x-pending">
    {phase === 'confirm' ? <>
      <div className="x-account"><CircleCheck/><div>已核对 X 账号<small>尚未读取关注名单</small></div></div>
      <label>要读取的 X 账号<span className="select">
        <select value={index} aria-label="要读取的 X 账号" onChange={e => { pick(Number(e.target.value)); authorize(false) }}>
          {accounts.map(a => <option key={a.index} value={a.index}>@{a.handle}</option>)}
        </select></span>
      </label>
      <label>本次最多读取几位<Select label="本次最多读取几位" options={hosted ? limits : limits.slice(0, -1)} value={limit} change={v => { count(v); authorize(false) }}/></label>
      {all ? <p className="caution">每位约 $0.01 等值套餐额度。将连续读取，每页最多 100 位，本次上限 10,000 位。额度不足、限流或快照时停止，不会购买额度。</p> :
        <p className="note">{hosted ? '预计使用约 $' + (Number(limit) / 100).toFixed(2) + ' 等值套餐额度。额度不足时可能返回历史快照。' :
          '本次读取将使用发行方的 X API 额度，按 X 控制台计价。'}不会自动翻页或重试。</p>}
      <label className="check"><input type="checkbox" checked={approve} onChange={e => authorize(e.target.checked)}/>
        {all ? '同意使用现有套餐额度，连续读取全部关注' : '同意使用额度，读取这次选择的关注对象'}</label>
      <button className="primary wide" disabled={!approve} onClick={read}><ShieldCheck/>{all ? '读取并预览全部关注' : '读取并预览 ' + limit + ' 位'}</button>
    </> : <>
      <p className="note" role="status">{phase === 'starting' ? '正在打开官方授权页…' :
        phase === 'waiting' ? '请在新窗口完成授权，然后回到这里核对账号。连接将在 5 分钟后过期。' :
        phase === 'authorizing' ? '正在核对已连接的 X 账号…' :
        phase === 'closing' ? '正在断开授权…' : (all ? '已返回 ' + collected + ' 位，正在分批读取。' : '正在读取并断开本次授权。') + '取消后会丢弃结果，已使用的额度无法退回。'}</p>
      {fallback && <a className="primary wide" href={fallback} {...external}>打开授权页<ExternalLink/></a>}
    </>}
    <button className="secondary wide" disabled={phase === 'closing'} onClick={stop}>取消并断开</button>
  </div>
}
