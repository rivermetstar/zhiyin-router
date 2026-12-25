import { useRef, useState } from 'react'
import { Download, LockKeyhole, Smartphone } from 'lucide-react'
import { makeSelection, unlockSelection, type SealedSelection } from '../data/x-file.ts'
import type { XEntry } from '../platforms/x-import.ts'
import type { XRow } from '../../server/x.ts'
import { InlineError } from './primitives.tsx'

export function TransferOut({ entries }: { entries: XEntry[] }) {
  const panel = useRef<HTMLDetailsElement>(null)
  const [agreed, agree] = useState(false)
  const [password, enter] = useState('')
  const [repeat, again] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [finished, done] = useState(false)
  const clear = () => { enter(''); again(''); agree(false) }
  const exportFile = async () => {
    if (busy || !agreed) return
    if (password !== repeat) { fail('两次输入的文件口令不一致。'); return }
    setBusy(true); fail('')
    try {
      const file = await makeSelection(entries, password, agreed)
      if (!panel.current?.open) return
      const a = document.createElement('a')
      const url = URL.createObjectURL(new Blob([file], { type: 'application/json' }))
      a.href = url
      a.download = 'zhiyin-x.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 3000)
      clear(); done(true)
    } catch (e) { fail(e instanceof Error && !(e instanceof DOMException) ? e.message : '加密失败，未下载文件。') }
    finally { setBusy(false) }
  }
  return <details className="x-out" ref={panel} onToggle={e => {
    if (!e.currentTarget.open) { clear(); done(false); fail('') }
  }}>
    <summary><Smartphone/>在自己的手机上继续</summary>
    <p className="note">只加密选中的名字、用户名和 ID。不含登录信息、兴趣或权限。无需先存入电脑名册。</p>
    {finished ? <p className="note" role="status">已请求下载 zhiyin-x.json。请用隔空投送或数据线传到自己的手机，在手机的「从 X 导入关注」中选择此文件。导入后请删除副本。</p> : <>
      <label>新建文件口令<input value={password} autoComplete="new-password" type="password" maxLength={128}
        placeholder="至少 12 位，请勿复用其他密码" disabled={busy} onChange={e => { enter(e.target.value); fail('') }}/></label>
      <label>重复文件口令<input value={repeat} autoComplete="new-password" type="password" maxLength={128}
        disabled={busy} onChange={e => { again(e.target.value); fail('') }}/></label>
      <label className="check"><input type="checkbox" checked={agreed} disabled={busy} onChange={e => agree(e.target.checked)}/>
        我获准在自己的设备间转移所选账号，会单独保管文件口令</label>
      <InlineError message={error}/>
      <button className="secondary wide" disabled={busy || !agreed || !password || !repeat} onClick={exportFile}>
        <Download/>{busy ? '正在加密…' : '下载 ' + entries.length + ' 位的加密文件'}
      </button>
    </>}
  </details>
}

export function TransferIn({ file, done, back }: { file: SealedSelection; done: (rows: XRow[]) => void; back: () => void }) {
  const [password, enter] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const open = async () => {
    if (busy || !password) return
    setBusy(true)
    try {
      const rows = await unlockSelection(file, password)
      if (input.current) done(rows)
    } catch (e) { fail((e as Error).message); enter('') }
    finally { setBusy(false) }
  }
  return <>
    <p className="note">已识别知音路由加密文件。请输入下载文件时单独设置的口令。解密和去重均在本机完成。</p>
    <label>加密文件口令<input ref={input} type="password" autoComplete="off" maxLength={128} value={password}
      disabled={busy} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void open() }}
      onChange={e => { enter(e.target.value); fail('') }}/></label>
    <InlineError message={error}/>
    <button className="primary wide" disabled={!password || busy} onClick={open}><LockKeyhole/>{busy ? '正在解密…' : '在本机解密并预览'}</button>
    <button className="secondary wide" onClick={back}>放弃并选择其他文件</button>
  </>
}
