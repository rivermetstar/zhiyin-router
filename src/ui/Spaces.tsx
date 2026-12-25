import { useEffect, useState } from 'react'
import { Check, ChevronRight, Lock, PauseCircle, PlayCircle, ShieldCheck } from 'lucide-react'
import { MODES, type Mode, type State } from '../core/types.ts'
import { hasVault } from '../data/vault.ts'
import { version } from '../../package.json'
import { onDesktop } from '../platforms/desktop.ts'
import { InlineError, Sheet } from './primitives.tsx'

export function SpaceSheet({ state, close, unlock, error, personalRequested }: {
  state: State; close: () => void; unlock: (password?: string, creating?: boolean) => Promise<void>; error: string; personalRequested?: boolean
}) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [exists, setExists] = useState<boolean>()
  const [ready, setReady] = useState(!!personalRequested)
  const [consent, setConsent] = useState(false)
  const [pending, setPending] = useState(false)
  useEffect(() => { hasVault().then(setExists).catch(() => {}) }, [])
  const demo = state.scope === 'demo'
  return <Sheet title="联系人空间" close={close}>
    {ready && exists === undefined ? <p className="note">正在检查本机资料…</p> : !ready ? <>
      <button className="choice" onClick={() => demo ? close() : void unlock()}>
        <span>虚拟联系人<small>用模拟对话体验匹配，完全不会外发。</small></span>{demo ? <Check/> : <ChevronRight/>}</button>
      <button className="choice" disabled={exists === undefined} onClick={() => demo ? setReady(true) : close()}>
        <span>我的联系人<small>本机加密保存，只添加已获授权的账号。</small></span>{demo ? <ChevronRight/> : <Check/>}</button>
      {!demo && <button className="secondary wide" onClick={() => unlock()}><Lock/>锁定并返回虚拟联系人</button>}
    </> : <form onSubmit={async e => {
      e.preventDefault()
      setPending(true)
      try { await unlock(password, !exists) } finally { setPending(false) }
    }}>
      <p className="note">联系人、偏好和记录仅保存在这个浏览器，以口令加密。忘记口令或清除浏览器数据将无法恢复。刷新自动锁定。</p>
      <label>{exists ? '本机口令' : '创建本机口令'}<input type="password" minLength={8} autoComplete={exists ? 'current-password' : 'new-password'} required placeholder="至少 8 位" value={password} onChange={e => setPassword(e.target.value)}/></label>
      {!exists && <><label>重复口令<input value={again} autoComplete="new-password" onChange={e => setAgain(e.target.value)} type="password" required/></label>
        <label className="check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>我只添加获准联系的朋友，发送由我在平台内确认。</label></>}
      <InlineError message={error || (!exists && again && again !== password ? '两次输入不一致' : '')}/>
      <button className="primary wide" disabled={pending || (!exists && (!consent || password !== again))}>{exists ? '解锁' : '创建加密空间'}</button>
    </form>}
  </Sheet>
}

export function ModeSheet({ state, close, change }: { state: State; close: () => void; change: (m: Mode) => void }) {
  return <Sheet title="分发模式" close={close}>
    {MODES.map((mode, i) => <button key={mode} className="choice"
      disabled={i === 2 && state.scope !== 'demo'} onClick={() => change(mode)}>
      <span>{mode}<small>{['只建议给谁，不生成草稿。', '为每位朋友拟好草稿，由你逐人确认。',
        '仅在虚拟空间模拟。需要先在联系人详情中授权人选、主题、平台与频率。'][i]}</small></span>
      {state.mode === mode && <Check/>}
    </button>)}
  </Sheet>
}

export function Settings({ state, open, pause, close, erase, modelControl }: {
  state: State; open: (name: 'space' | 'mode') => void; close: () => void; pause: () => void; erase: () => void; modelControl?: React.ReactNode
}) {
  const [removing, setRemoving] = useState(false)
  return <Sheet title="设置与隐私" close={close}>
    <button className="choice" onClick={() => open('space')}>联系人空间<small>{state.scope === 'demo' ? '虚拟联系人' : '我的联系人'}</small><ChevronRight/></button>
    <button className="choice" onClick={() => open('mode')}>分发模式<small>{state.mode}</small><ChevronRight/></button>
    <button className="choice" onClick={pause}>{state.paused ? '恢复分发' : '暂停分发'}{state.paused ? <PlayCircle/> : <PauseCircle/>}</button>
    <p className="note with-icon"><ShieldCheck/>默认使用本机 BGE 中文向量模型。模型离线不可用时按本地规则匹配。图片和视频在本机识别，外部精排需要单次确认。</p>
    {modelControl}
    <p className="note">不保存原始消息与媒体。操作记录保留话题、时间、反馈和用于去重的摘要。暂停不会撤回已在其他应用打开的草稿。</p>
    {!removing ? <button className="danger text-btn" onClick={() => setRemoving(true)}>{state.scope === 'demo' ? '重置虚拟体验' : '删除本机个人资料'}</button> :
      <div className="confirm-danger"><p>当前空间的联系人、暂存名单和记录都会被清除，操作无法恢复。</p>
        <div className="pair"><button className="secondary" onClick={() => setRemoving(false)}>取消</button><button className="danger secondary" onClick={erase}>确认清除</button></div></div>}
    <small>知音路由 {version} · {onDesktop ? '本机桌面版' : '网页版'} · 资料仅保存在当前浏览器</small>
  </Sheet>
}
