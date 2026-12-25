import { useEffect, useRef, useState } from 'react'
import { Bluetooth, Check, ChevronRight, CircleStop, LockKeyhole, ShieldCheck, Smartphone, Trash2 } from 'lucide-react'
import { onDesktop } from '../platforms/desktop.ts'
import { addNotice, notice, type Notice } from '../core/notifications.ts'
import { InlineError } from './primitives.tsx'

type Device = { index: number; name: string }
type Phase = 'off' | 'checking' | 'listing' | 'select' | 'connecting' | 'listening' | 'stopping'
type Data = { id?: string; windows?: boolean; available?: boolean; devices?: Device[]
  items?: Notice[]; phase?: 'connecting' | 'listening'; error?: string; stopped?: boolean }
const unavailable = '本机连接中断，已停止读取。请检查桌面版和 iPhone。'
const external = { target: '_blank', rel: 'noopener noreferrer' }
async function request(action: 'status' | 'check' | 'list' | 'open' | 'poll' | 'clear' | 'stop', args = {}): Promise<Data> {
  if (!onDesktop) throw Error()
  const response = await fetch('/api/duoshan/' + action, {
    ...(action === 'status' ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Zhiyin-Action': 'phone-preview' },
      body: JSON.stringify(args),
    }),
    signal: AbortSignal.timeout(action === 'check' ? 45_000 : 25_000), keepalive: action === 'stop',
    credentials: 'omit', cache: 'no-store', redirect: 'error',
  })
  const data = await response.json()
  if (!response.ok && !data.error) throw Error()
  return data
}
async function stopSession(id: string) {
  try { await request('stop', { id }) } catch { /* server expires idle sessions */ }
}

export function PhonePreview({ visible, personal, paused, unlock }: {
  visible: boolean; personal: boolean; paused: boolean; unlock: () => void
}) {
  const [available, setAvailable] = useState<boolean>()
  const [checked, ready] = useState(false)
  const [agreed, agree] = useState(false)
  const [consent, approve] = useState(false)
  const [devices, setDevices] = useState<Device[]>([])
  const [index, choose] = useState(-1)
  const [phase, setPhase] = useState<Phase>('off')
  const [error, fail] = useState('')
  const [items, show] = useState<Notice[]>([])
  const [sample, simulate] = useState(false)
  const [manual, setText] = useState('')
  const id = useRef('')
  const round = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const pollSeq = useRef(0)
  const notes = useRef<HTMLElement>(null)
  const off = phase === 'off'

  const reset = () => {
    round.current++
    clearTimeout(timer.current)
    if (id.current) void stopSession(id.current)
    id.current = ''
  }
  const clearState = () => {
    setDevices([]); agree(false); approve(false); choose(-1); show([]); setText(''); simulate(false)
  }
  const cancel = (reason = '') => {
    reset(); clearState(); setPhase('off'); fail(reason)
  }
  useEffect(() => {
    let alive = true
    if (onDesktop) void request('status').then(data => { if (alive) setAvailable(!!data.windows) })
      .catch(() => { if (alive) setAvailable(false) })
    else setAvailable(false)
    const hide = () => cancel()
    window.addEventListener('pagehide', hide)
    return () => { alive = false; window.removeEventListener('pagehide', hide); reset() }
  }, [])
  useEffect(() => { if (paused) cancel() }, [paused])
  useEffect(() => {
    if (off && notes.current && notes.current.getBoundingClientRect().top + 210 > window.innerHeight) {
      notes.current.scrollIntoView({ block: 'start' })
    }
  }, [items[0]?.id, off])
  // Hand-pasted and demo previews have no desktop polling loop to expire them.
  useEffect(() => {
    if (!off || !items.length) return
    const expiry = items[items.length - 1].time + 15 * 60_000
    const timeout = window.setTimeout(() => {
      show(list => list.filter(item => Date.now() - item.time < 15 * 60_000))
    }, Math.max(50, expiry - Date.now()))
    return () => clearTimeout(timeout)
  }, [items, off])

  async function check() {
    if (paused || !off) return
    const n = ++round.current
    fail(''); setPhase('checking')
    try {
      const result = await request('check')
      if (round.current !== n) return
      ready(!!result.available)
      setPhase('off')
      if (!result.available) fail(result.error || '没有检测到可用的低功耗蓝牙适配器。')
    } catch { if (n === round.current) cancel(unavailable) }
  }
  async function list() {
    if (!personal || paused || !off || !agreed) return
    const n = ++round.current
    show([]); simulate(false); fail(''); setPhase('listing')
    try {
      const result = await request('list', { consent: true })
      if (n !== round.current) { if (result.id) void stopSession(result.id); return }
      if (!result.id || !result.devices?.length) return cancel(result.error || unavailable)
      id.current = result.id
      setDevices(result.devices)
      setPhase('select')
      timer.current = window.setTimeout(() => {
        if (n === round.current) cancel('设备选择已过期，请重新选择。')
      }, 80_000)
    } catch { if (n === round.current) cancel(unavailable) }
  }
  async function poll(n: number) {
    if (n !== round.current || !id.current) return
    const seq = pollSeq.current
    try {
      const result = await request('poll', { id: id.current })
      if (n !== round.current) return
      if (result.error || !result.phase) return cancel(result.error || unavailable)
      setPhase(result.phase)
      if (seq === pollSeq.current) show(result.items ?? [])
      timer.current = window.setTimeout(() => void poll(n), result.phase === 'listening' ? 2500 : 950)
    } catch { if (n === round.current) cancel(unavailable) }
  }
  async function start() {
    if (!id.current || !personal || paused || phase !== 'select' || !consent || index < 0) return
    const n = ++round.current
    clearTimeout(timer.current)
    setPhase('connecting')
    try {
      const value = await request('open', { id: id.current, source: 'duoshan', index, consent: true })
      if (n !== round.current) return
      if (value.error) return cancel(value.error)
      void poll(n)
    } catch { if (n === round.current) cancel(unavailable) }
  }
  async function stop() {
    const n = ++round.current
    const key = id.current
    id.current = ''
    clearTimeout(timer.current)
    setPhase('stopping'); clearState()
    if (key) await stopSession(key)
    if (n === round.current) setPhase('off')
  }
  async function clear() {
    const n = round.current
    pollSeq.current++
    show([]); simulate(false)
    if (id.current) {
      try {
        const value = await request('clear', { id: id.current })
        if (n === round.current && value.error) cancel(value.error)
      } catch { if (n === round.current) cancel(unavailable) }
      pollSeq.current++
    }
  }
  function example() {
    if (paused || !off) return
    simulate(true); setText('')
    show([notice('夏安', '周六一起去走山路吗？'), notice('小野', '上次你提的那本书叫什么？'),
      notice('林舟', '分享了一段海边的短片'), notice('小林', '验证码 123456')])
  }

  if (!visible) return !paused && (phase === 'connecting' || phase === 'listening') ?
    <div className="connection-state phone-background">
      <span role="status">{phase === 'connecting' ? '正在连接 iPhone' : '多闪正在接收 · ' + items.length + ' 条'}</span>
      <button className="link-btn" onClick={stop}><CircleStop/>停止并清空</button>
    </div> : null
  return <>
    <div className="inbox-title">
      <span className="inbox-symbol"><Smartphone/></span><div><h2>多闪 · iPhone 通知</h2>
      <small>只整理给自己 · 不转发 · 不读聊天历史</small></div>
    </div>
    {paused ? <p className="note">已暂停接收，临时预览已清空。</p> : <>
      {!off && phase !== 'checking' && <>
        {phase === 'select' ? <>
          <label>选择自己的 iPhone<select aria-label="选择自己的 iPhone" value={index} onChange={e => { choose(Number(e.target.value)); approve(false) }}>
            <option value="-1">请选择已配对的手机</option>
            {devices.map(d => <option key={d.index} value={d.index}>{d.name}</option>)}
          </select></label>
          <p className="caution"><ShieldCheck/><span>系统通知共享权限覆盖多个应用。接收器先核对来源，仅对多闪的新通知请求标题和预览，可能包含私人信息。只在个人电脑上使用。</span></p>
          <label className="check"><input type="checkbox" checked={consent} disabled={index < 0} onChange={e => approve(e.target.checked)}/>
            已核对本人设备，允许临时在本机整理多闪的新通知预览</label>
          <button className="primary wide" disabled={!consent || index < 0} onClick={start}><Bluetooth/>开始接收多闪提醒</button>
        </> : <div className="connection-state" role="status"><Bluetooth/>{phase === 'listening' ?
          '正在接收多闪提醒' : phase === 'connecting' ? '正在连接，若 iPhone 提示请确认共享系统通知…' :
            phase === 'stopping' ? '正在断开…' : '正在读取已配对的设备名…'}</div>}
        <p className="note">保持收件箱打开。最多显示最近 15 分钟内的 30 条预览。暂停、锁定、离开收件箱或断开会清空它们。</p>
        <button className="secondary wide" disabled={phase === 'stopping'} onClick={stop}><CircleStop/>停止并清空</button>
      </>}
      {(off || phase === 'checking') && <>
        {available ? <>
          <ol className="tg-steps">
            <li><div><b>在 Windows 蓝牙设置中配对 iPhone</b><p>也可用微软「手机连接」完成配对。无需授予知音路由短信或通讯录权限。</p></div></li>
            <li><div><b>允许共享系统通知</b><p>在 iPhone 的「设置 → 蓝牙」中点电脑旁的 ⓘ，查看共享选项。多闪需要开启通知，有些预览只有解锁后可见。</p></div></li>
          </ol>
          <button className="link-btn" disabled={!off} onClick={check}>{checked ? <Check/> : <Bluetooth/>}
            {phase === 'checking' ? '正在检查…' : checked ? '蓝牙可用 · 重新检查' : '仅检查本机蓝牙'}</button>
          {personal ? <>
            <label className="check"><input type="checkbox" checked={agreed} onChange={e => agree(e.target.checked)}/>
              允许在这台电脑上列出已配对的蓝牙设备名</label>
            <button className="primary wide" disabled={!off || !agreed} onClick={list}>选择配对设备<ChevronRight/></button>
          </> : <button className="primary wide" disabled={!off} onClick={unlock}><LockKeyhole/>打开个人空间并设置</button>}
        </> : available === false && <div className="x-local"><div><b>在 Windows 桌面版接收</b>
          <p>网页无法读取 iPhone 其他应用的通知。可在电脑上打开知音路由，配对并授权后试收多闪通知。手机上也能手动整理单条预览。</p>
          <div className="x-links">
            <a {...external} href="https://github.com/rivermetstar/zhiyin-router/releases/latest">下载桌面版</a>
            {!personal && <button className="link-btn" onClick={unlock}>打开个人空间手动整理</button>}
          </div>
        </div></div>}
        <button className="tg-example" onClick={example} disabled={!off}>用虚拟多闪消息试一下<ChevronRight/></button>
        {personal && <details><summary>手动整理一条消息</summary>
          <p className="note">仅粘贴获准处理的内容。预览留在本机内存，不进入分享队列。</p>
          <label>多闪消息预览<textarea className="draft" maxLength={420} value={manual} onChange={e => setText(e.target.value)}/></label>
          <button className="secondary wide" disabled={!manual.trim() || !off} onClick={() => {
            show(addNotice(sample ? [] : items, notice('多闪', manual)))
            simulate(false); setText('')
          }}>仅整理给自己</button>
        </details>}
      </>}
      <InlineError message={error}/>
      {!!items.length && <section className="duo-notes" ref={notes}>
        <div className="row between"><b>{sample ? '虚拟提醒' : '仅自己可见'} · {items.length} 条</b>
          <button className="link-btn" onClick={clear}><Trash2/>清空预览</button>
        </div>
        {items.map(item => <article key={item.id}>
          <div className="row between"><b dir="auto">{item.sender}</b><span>{item.group}</span></div>
          <p dir="auto">{item.summary}</p>
        </article>)}
      </section>}
    </>}
    <details className="phone-help"><summary>没有收到消息怎么办？</summary>
      <p className="note">先确认这条新通知出现在 iPhone 通知中心。如果多闪正在前台、通知已静音或系统不提供预览，电脑可能收不到内容。连接只获取通知，不支持回复或代发。可随时在 iPhone 关闭共享系统通知。</p>
      <a {...external} href="https://github.com/rivermetstar/zhiyin-router/blob/main/docs/duoshan.md">查看配对与撤销指南</a>
    </details>
  </>
}
