import { ClipboardCopy, CircleCheck } from 'lucide-react'
import type { Approval } from './Results.tsx'
import { InlineError, PageTitle } from './primitives.tsx'
import { useDraftCopy } from './useDraftCopy.ts'
import type { LogEntry, Match } from '../core/types.ts'

export type PendingHandoff = { id: string; approval: Approval; match: Match }
export function HandoffReturn({ pending, name, busy, error, done }: {
  pending: PendingHandoff; name: string; busy: string; error: string
  done: (status?: LogEntry['delivery']) => void
}) {
  const { draft, platform, system } = pending.approval
  const { box, waiting, copied, status, copy } = useDraftCopy(draft, pending.id, !!busy)
  const disabled = !!busy || waiting
  return <div className="results">
    <PageTitle title="核对分享结果" />
    <section className="card match-card handoff-return">
      <h2>{name} · {platform}</h2>
      <p className="note">{system ? '系统分享可能选到了其他人，请核对实际对象。' :
        '请在聊天里核对收件人并点发送。如果没看到文字，可以在这里复制。'}</p>
      <textarea className="draft" ref={box} aria-label="刚才的草稿" readOnly value={draft}/>
      <button className="secondary wide" disabled={disabled} onClick={() => copy()}>
        {copied ? <CircleCheck/> : <ClipboardCopy/>}{copied ? '已复制' : '复制刚才的草稿'}</button>
      {status === 'manual' && <p className="note" role="status">请长按选中的文字手动复制。</p>}
      <p className="note">知音路由收不到平台回执。离开后只保留操作记录，草稿会清除。</p>
      <InlineError message={error}/>
      <div className="pair">
        <button className="secondary" disabled={disabled} onClick={() => done('没有发送')}>没发，重试</button>
        <button className="primary" disabled={disabled} onClick={() => done('已手动发送')}>已手动发送</button>
      </div>
      <button className="link-btn wide" disabled={disabled} onClick={() => done()}>稍后在记录中确认</button>
    </section>
  </div>
}
