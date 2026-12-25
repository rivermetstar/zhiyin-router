import { useState, type ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { State } from '../core/types.ts'
import type { Edit } from '../App.tsx'
import type { ImportPlatform } from '../platforms/imported.ts'
import { ChannelIcon, InlineError } from './primitives.tsx'
import { ImportChoices } from './ImportChoices.tsx'

export function ImportPreview<T extends { name: string }>({ platform, preview, demo, edit, finish, back,
  save, account, address, detail, children, transfer, stage }: {
  platform: ImportPlatform
  preview: { entries: T[]; skipped: number; duplicates: number; conflicts: number }
  demo: boolean; edit: Edit; finish: (message?: string) => void; back: () => void
  save: (state: State, rows: T[], consent: boolean, labels: string) => void
  account: (row: T) => string; address?: (row: T) => string; detail?: (row: T) => string
  children?: ReactNode
  transfer?: (rows: T[]) => ReactNode
  stage?: (state: State, rows: T[], consent: boolean) => void
}) {
  const { entries, skipped, duplicates, conflicts } = preview
  const [selected, select] = useState(() => new Set(entries))
  const [error, fail] = useState('')
  const [busy, saving] = useState(false)
  const [consent, agree] = useState(false)
  const [labels, setLabels] = useState('')
  const change = (next: typeof selected) => { select(next); agree(false) }
  const commit = async (later = false) => {
    if (busy || demo || !consent || !selected.size) return
    saving(true)
    try {
      await edit(s => later && stage ? stage(s, [...selected], consent) : save(s, [...selected], consent, labels))
      finish(later ? '已在 X 导入页加密暂存名单，未启用联系人' : '已加密保存 ' + selected.size + ' 位，默认停用')
    } catch (e) { fail(e instanceof Error && !(e instanceof DOMException) ? e.message : '保存失败，请重试。'); saving(false) }
  }

  return <section className="card tg-preview">
    <div className="tg-title">
      <ChannelIcon platform={platform}/>
      <div><h2>{demo ? '示例预览' : '核对 ' + platform + ' 联系人'}</h2>
        <small>可导入 {entries.length} 位 · 重复 {duplicates} 位{skipped > 0 && ' · 无有效资料 ' + skipped + ' 位'}{conflicts > 0 && ' · 账号冲突 ' + conflicts + ' 位'}</small>
      </div>
    </div>
    {children}
    {demo && <p className="note">以下均为虚拟联系人。可以试选，不会写入通讯录。</p>}
    {conflicts > 0 && <p className="note">部分账号对应的用户 ID 不同，已保留原资料并跳过冲突项。</p>}
    {entries.length > 0 ? <>
      <ImportChoices items={entries} selected={selected} account={account} address={address} detail={detail} change={change} disabled={busy}/>
      {!demo && <>
        <label>所选朋友的共同兴趣（选填）<input maxLength={150} value={labels} disabled={busy} onChange={e => { setLabels(e.target.value); agree(false) }} placeholder="如徒步、旅行，留空可稍后填写"/></label>
        <label className="check"><input type="checkbox" checked={consent} disabled={busy} onChange={e => agree(e.target.checked)}/>
          我已获准在本机保存所选联系人。导入后保持停用。</label>
        <InlineError message={error}/>
        <button className="primary wide" disabled={!consent || !selected.size || busy} onClick={() => commit()}>
          <ShieldCheck/>{busy ? '正在加密…' : '确认导入 ' + selected.size + ' 位'}
        </button>
        {stage && !labels.trim() && <button className="secondary wide" disabled={!consent || !selected.size || busy}
          onClick={() => commit(true)}>加密暂存名单，稍后导入</button>}
        {!busy && selected.size > 0 && transfer?.([...selected])}
      </>}
    </> : <p className="note">没有可新增的联系人。已有资料和权限保持不变。</p>}
    <button className={(demo ? 'primary' : 'secondary') + ' wide'} disabled={busy} onClick={back}>
      {demo ? '结束示例，返回导入' : '放弃预览并返回'}
    </button>
  </section>
}
