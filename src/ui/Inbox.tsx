import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { ChevronRight, ClipboardPaste, Inbox as InboxIcon, LockKeyhole, MessageSquare, Sparkles, Trash2 } from 'lucide-react'
import type { State } from '../core/types.ts'
import { enqueue, planIdea, type QueuedIdea } from '../core/inbox.ts'
import { ideas } from '../data/demo.ts'
import { embedTexts } from '../models/client.ts'
import { onDesktop } from '../platforms/desktop.ts'
import { ChannelIcon, InlineError, PageTitle } from './primitives.tsx'
import { PhonePreview } from './PhonePreview.tsx'
import './telegram.css'
import './x.css'
import './inbox.css'

type Props = {
  state: State; phone: boolean; switchTo: (phone: boolean) => void; unlock: (text?: string) => void
  queue: QueuedIdea[]; update: Dispatch<SetStateAction<QueuedIdea[]>>; open: (row: QueuedIdea) => void
}
export default function Inbox({ state, queue, update, phone, switchTo, unlock, open }: Props) {
  const [text, enter] = useState('')
  const [error, fail] = useState('')
  const [pasteBusy, reading] = useState(false)
  const [showPhone, mounted] = useState(phone)
  const field = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLElement>(null)
  const latest = useRef(queue)
  const personal = state.scope === 'personal'
  const head = queue.find(item => !item.failed && item.ready?.rev !== state.rev)
  useEffect(() => { if (phone) mounted(true) }, [phone])
  useEffect(() => { latest.current = queue }, [queue])
  useEffect(() => {
    if (!phone && queue.length && list.current && list.current.getBoundingClientRect().top + 290 > window.innerHeight) {
      list.current.scrollIntoView({ block: 'start' })
    }
  }, [phone, queue[0]?.id])
  useEffect(() => {
    if (!head || state.paused) return
    let alive = true
    const finish = (patch: Partial<QueuedIdea>) => {
      if (alive) update(list => list.map(row => row.id === head.id ? { ...row, ...patch } : row))
    }
    void planIdea(head.text, state, embedTexts).then(data => finish({ ready: { rev: state.rev, data } })).catch(() => finish({ failed: true }))
    return () => { alive = false }
  }, [head?.id, state, update])

  const add = (value: string) => {
    if (state.paused || !field.current) return
    try { update(enqueue(latest.current, value)); enter(''); fail('') }
    catch (e) { fail((e as Error).message) }
  }
  async function paste() {
    if (pasteBusy || state.paused) return
    const target = field.current
    reading(true)
    try {
      const value = await navigator.clipboard.readText()
      if (target && target === field.current && !target.disabled && target.getClientRects().length) add(value)
    } catch { field.current?.focus(); fail('未取得剪贴板权限，请手动粘贴。') }
    finally { reading(false) }
  }
  return <div className="inbox">
    <PageTitle title="本机收件箱"/>
    <section className="card inbox-pane">
      <div className="channel-tabs" role="group" aria-label="收件箱来源">
        <button aria-pressed={!phone} onClick={() => switchTo(false)}><InboxIcon/>我的分享{queue.length > 0 && ' · ' + queue.length}</button>
        <button aria-pressed={phone} onClick={() => switchTo(true)}><MessageSquare/>多闪提醒</button>
      </div>
      {(showPhone || phone) && <PhonePreview visible={phone} personal={personal} paused={state.paused} unlock={() => unlock()}/>}
      <div hidden={phone}>
        <h2>把想法交给知音</h2>
        <p className="note">自动匹配 1–3 位朋友，等你核对。没有合适的人就不分发。</p>
        <textarea className="draft" ref={field} aria-label="交给助手的内容" value={text} maxLength={3000} disabled={state.paused} readOnly={pasteBusy}
          placeholder="写一句话，或粘贴带标题的链接…" onChange={e => { enter(e.target.value); fail('') }}/>
        <div className="inbox-actions">
          <button className="secondary" disabled={state.paused || pasteBusy || !!text} onClick={paste}>
            <ClipboardPaste/>{pasteBusy ? '正在粘贴' : '粘贴并匹配'}</button>
          <button className="primary" disabled={!text.trim() || state.paused || pasteBusy} onClick={() => add(text)}><Sparkles/>加入队列</button>
        </div>
        <InlineError message={error}/>
        {!personal && <div className="inbox-hint">
          <button className="link-btn" disabled={state.paused || pasteBusy} onClick={() => add(ideas[0][0])}>用示例试收</button>
          <button className="link-btn" onClick={() => unlock()}><LockKeyhole/>打开个人空间</button>
        </div>}
        <p className="inbox-privacy">只暂存于当前窗口，刷新、锁定或切换空间后清空。{!personal && '当前使用虚拟联系人。'}</p>
        <details><summary>从 iPhone 共享菜单交给知音</summary>
          <p className="note">私人内容请复制后在这里粘贴。公开文字或链接可用「快捷指令」接收共享输入，URL 编码后打开下方地址，在等号后插入编码结果。</p>
          {onDesktop ? <p className="note">请在 iPhone 打开自己的知音路由网页，进入「收件箱」复制那台设备上的地址。本机地址仅限这台电脑使用，手机和电脑各自保存资料。</p> :
            <code>{location.origin + location.pathname + '#share='}</code>}
          <p className="note">接收后会清除地址中的内容。浏览器或快捷指令仍可能保留历史。不会自动发送。</p>
        </details>
      </div>
    </section>
    {!phone && !!queue.length && <section className="inbox-list" ref={list}>
      <div className="row between"><h2>待确认 · {queue.length}</h2><button className="link-btn" onClick={() => update([])}>清空队列</button></div>
      {queue.map(item => {
        const result = !state.paused && item.ready?.rev === state.rev ? item.ready.data : undefined
        return <article className="card" key={item.id}>
          <div className="row between">
            <small role="status">{state.paused ? '分发已暂停' : item.failed ? '无法完成分析' : !result ? '正在本机匹配…' :
              !result.matches.length ? '没有合适的人 · 未分发' : result.matches.length + ' 位候选 · 未发送'}</small>
            <button className="icon" aria-label="移出队列" onClick={() => update(list => list.filter(r => r.id !== item.id))}><Trash2/></button>
          </div>
          <p className="queue-copy" dir="auto">{item.text}</p>
          {!!result?.matches.length && <div className="inbox-matches">
            {result.matches.map(m => <span key={m.contactId}><ChannelIcon platform={m.platform}/>
              {state.contacts.find(c => c.id === m.contactId)?.name}</span>)}
          </div>}
          {result?.analysis.opaque && <small>链接缺少上下文，建议补充标题。</small>}
          <div className="inbox-hint">
            {!personal && <button className="link-btn" onClick={() => unlock(item.text)}>用我的联系人匹配</button>}
            {result && <button className="link-btn" onClick={() => open(item)}>{result.matches.length ? '核对推荐' : '查看详情'}<ChevronRight/></button>}
          </div>
        </article>
      })}
    </section>}
  </div>
}
