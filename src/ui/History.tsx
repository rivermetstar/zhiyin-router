import { useState } from 'react'
import { CalendarDays, ChevronRight } from 'lucide-react'
import { ACTIONS, RESPONSES, type LogEntry, type State } from '../core/types.ts'
import { Avatar, PageTitle, Sheet } from './primitives.tsx'

export function History({ state, patch }: { state: State; patch: (id: string, update: Partial<LogEntry>) => void }) {
  const [selected, setSelected] = useState('')
  const entry = state.events.find(e => e.id === selected)
  return <div className="history">
    <PageTitle title="分享记录"/>
    <div className="card collection">
      {!state.events.length && <div className="empty"><CalendarDays/><h2>还没有记录</h2><p>确认、拒绝和反馈会留在这里，不保存消息正文。</p></div>}
      {state.events.map(e => {
        const c = state.contacts.find(x => x.id === e.contactId)
        const interactive = c && ['simulated', 'automatic', 'opened', 'copied', 'system'].includes(e.action)
        const desc = [e.platform, ...(e.topics ?? []), e.note, e.response].filter(Boolean).join(' · ')
        return <button key={e.id} className="profile-line" disabled={!interactive} onClick={() => setSelected(e.id)}>
          {c ? <Avatar contact={c}/> : <span className="avatar letter"><CalendarDays/></span>}
          <span className="grow"><b>{[c?.name, e.delivery ?? ACTIONS[e.action]].filter(Boolean).join(' · ')}</b>
            {desc && <small>{desc}</small>}
            <small>{new Date(e.time).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })}</small>
          </span>
          {interactive && <ChevronRight/>}
        </button>
      })}
    </div>
    <p className="caption">点击分享记录补充反馈。未回复不会降低匹配分。</p>
    {entry && <Sheet title="这次交流怎么样？" close={() => setSelected('')}>
      {entry.action === 'system' && <p className="note">记录中的朋友和平台是原计划。若选择了其他聊天，请把这条记为没有发送。</p>}
      {state.scope === 'personal' && <><p className="note">平台没有提供回执，请记录实际结果。标为没有发送后，可以重新匹配。</p>
        <div className="pair">{(['已手动发送', '没有发送'] as const).map(delivery =>
          <button key={delivery} className={entry.delivery === delivery ? 'primary' : 'secondary'} onClick={() => {
            patch(entry.id, { delivery, response: undefined }); if (delivery === '没有发送') setSelected('')
          }}>{delivery}</button>)}</div></>}
      {(state.scope === 'demo' || entry.delivery === '已手动发送') && <>
        <p className="note">{state.scope === 'demo' ? '选择一个模拟反馈，观察推荐变化。' : '只记录对方已同意使用的反馈。'}未回复不计负分。</p>
        {RESPONSES.map(response => <button key={response} className="choice" onClick={() => { patch(entry.id, { response, respondedAt: Date.now() }); setSelected('') }}>
          {response}{entry.response === response && <small>当前</small>}</button>)}
      </>}
    </Sheet>}
  </div>
}
