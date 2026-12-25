import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, CirclePause, CirclePlay, Inbox as InboxIcon, Link2, Send, Settings as Gear, Users } from 'lucide-react'
import { analyze } from './core/analyze.ts'
import { enqueue, parseShortcut, type QueuedIdea } from './core/inbox.ts'
import { rank } from './core/rank.ts'
import { LocalModels, useLocalJudge } from './ui/LocalModels.tsx'
import type { ReviewChoice } from './ui/ReviewSheet.tsx'
import { applyReview } from './core/cloud.ts'
import { dispatch, feedback, log } from './core/actions.ts'
import { type State, type Results, type Mode, type Match, type Media, type Channel } from './core/types.ts'
import { clearModels, embedTexts, warmUp } from './models/client.ts'
import { receiveShare } from './data/incoming.ts'
import { readMedia } from './models/media.ts'
import { openSpace, save, erase, lock, Conflict } from './data/vault.ts'
import { Compose } from './ui/Compose.tsx'
import { ConfirmDraft, MatchList, type Approval } from './ui/Results.tsx'
import { HandoffReturn, type PendingHandoff } from './ui/HandoffReturn.tsx'
import { History } from './ui/History.tsx'
import { SpaceSheet, ModeSheet, Settings } from './ui/Spaces.tsx'
import { InlineError } from './ui/primitives.tsx'
import { PlatformCheck } from './ui/PlatformCheck.tsx'
import { deviceShare } from './platforms/device.ts'

const Contacts = lazy(() => import('./ui/Contacts.tsx'))
const TelegramImport = lazy(() => import('./ui/TelegramImport.tsx'))
const XImport = lazy(() => import('./ui/XImport.tsx'))
const Inbox = lazy(() => import('./ui/Inbox.tsx'))
const navigation = [{ name: '分享', icon: Send }, { name: '联系人', icon: Users }, { name: '平台', icon: Link2 },
  { name: '收件箱', icon: InboxIcon }, { name: '记录', icon: CalendarDays }] as const
type Page = (typeof navigation)[number]['name'] | 'Telegram' | 'X' | 'X 存档' | '多闪'
const hashPages = new Map<string, Page>([['#telegram', 'Telegram'], ['#x', 'X'], ['#connect', '平台'],
  ['#inbox', '收件箱'], ['#duoshan', '多闪'], ['#x-file', 'X 存档']])
type Dialog = 'settings' | 'space' | 'mode' | undefined
export type Edit = (mutate: (next: State) => void) => Promise<State>
const broadcast = typeof BroadcastChannel === 'function' ? new BroadcastChannel('zhiyin-changes') : undefined

function message(e: unknown) { return e instanceof Error ? e.message : '操作未完成，请重试' }

export default function App() {
  const [state, setState] = useState<State>()
  const [page, setPage] = useState<Page>(hashPages.get(location.hash) ?? (location.hash.startsWith('#share=') ? '收件箱' : '分享'))
  const importing = page === 'Telegram' || page === 'X' || page === 'X 存档'
  const inbox = page === '收件箱' || page === '多闪'
  const [queue, updateQueue] = useState<QueuedIdea[]>([])
  const carry = useRef<string | undefined>(undefined)
  const [dialog, setDialog] = useState<Dialog>()
  const [newChannel, setNewChannel] = useState<Channel>()
  const [text, setText] = useState('')
  const [media, setMedia] = useState<Media>()
  const [result, setResult] = useState<Results>()
  const [selected, select] = useState<Match>()
  const [pending, setPending] = useState<PendingHandoff>()
  const [retry, setRetry] = useState<Approval>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, notify] = useState('')
  const epoch = useRef(0)
  const judge = useLocalJudge()
  const scope = state?.scope ?? 'demo'
  const personal = scope === 'personal'
  function clearResults() {
    epoch.current++
    if (pending) { setText(''); setMedia(undefined) }
    setPending(undefined)
    setRetry(undefined)
    setResult(undefined)
    select(undefined)
    setDialog(undefined)
    setBusy('')
    setError('')
  }
  function resetInput() { clearResults(); setText(''); setMedia(undefined) }
  function navigate(to: Page) {
    clearResults()
    if (to !== '联系人') setNewChannel(undefined)
    setPage(to)
    const hash = [...hashPages].find(([, page]) => page === to)?.[0]
    history.replaceState(null, '', location.pathname + (hash ?? ''))
    window.scrollTo(0, 0)
  }
  async function unlock(password?: string, creating?: boolean) {
    try {
      const next = await openSpace(password === undefined ? 'demo' : 'personal', password, creating)
      if (next.scope === 'demo') lock()
      updateQueue(next.scope === 'personal' && carry.current ? enqueue([], carry.current) : [])
      carry.current = undefined
      clearModels()
      judge.reset()
      if (next.scope === 'personal') clearResults()
      else resetInput()
      setState(next)
      navigate(importing || inbox ? page :
        next.scope === 'personal' && (page === '平台' || !next.contacts.length) ? '联系人' : '分享')
    } catch (e) { setError(message(e)) }
  }
  useEffect(() => {
    if (!state) return
    const show = () => {
      if (location.hash.startsWith('#share=')) {
        const request = location.hash
        navigate('收件箱')
        if (state.paused) { setError('已暂停，未接收这条内容。恢复后请重新分享。'); return }
        try {
          const value = parseShortcut(request)
          if (value) updateQueue(enqueue(queue, value))
        } catch (e) { setError(message(e)) }
        return
      }
      const target = hashPages.get(location.hash)
      if (target) navigate(target)
    }
    if (location.hash.startsWith('#share=')) show()
    window.addEventListener('hashchange', show)
    return () => window.removeEventListener('hashchange', show)
  }, [pending, queue, state])
  useEffect(() => {
    openSpace('demo').then(setState).catch(() => setError('浏览器没有启用本地数据库，请允许网站存储后重试。'))
  }, [])
  useEffect(() => {
    // Visiting #connect for the first time should not download any models.
    if (page !== '分享') return
    const timer = setTimeout(() => {
      if (!(navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData) void warmUp()
      if (import.meta.env.PROD && 'serviceWorker' in navigator) {
        void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {})
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [page])
  useEffect(() => receiveShare((value, attachment) => {
    resetInput()
    setPage('分享')
    setText(value)
    if (attachment) void loadFile(attachment)
  }, () => setError('分享内容已失效，请重新分享或粘贴。')), [])
  useEffect(() => {
    const url = media?.url
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [media?.url])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 3800)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    if (!personal) return
    let timeout: number
    const refresh = () => { clearTimeout(timeout); timeout = window.setTimeout(() => void unlock(), 15 * 60_000) }
    refresh()
    window.addEventListener('pointerdown', refresh)
    window.addEventListener('keydown', refresh)
    return () => { clearTimeout(timeout); window.removeEventListener('pointerdown', refresh); window.removeEventListener('keydown', refresh) }
  }, [personal, page])
  useEffect(() => {
    if (!broadcast) return
    const changed = async ({ data }: MessageEvent) => {
      if (data.scope !== scope) return
      clearResults()
      try { setState(await openSpace(scope)); notify('其他窗口已更新资料，请重新匹配') }
      catch { await unlock() }
    }
    broadcast.addEventListener('message', changed)
    return () => broadcast.removeEventListener('message', changed)
  }, [scope, pending])
  if (!state) return <div className="bootstrap">{error || '正在打开知音路由…'}</div>
  const current = state
  const edit: Edit = async mutate => {
    const next = structuredClone(current)
    mutate(next)
    try {
      const updated = await save(next)
      setState(updated)
      broadcast?.postMessage({ scope })
      return updated
    } catch (e) {
      if (e instanceof Conflict) {
        clearResults()
        try { setState(await openSpace(scope)) } catch { await unlock() }
      }
      throw e
    }
  }
  const run = (change: (s: State) => void, ok: string) => {
    void edit(change).then(() => notify(ok)).catch(e => setError(message(e)))
  }
  function pause() {
    clearResults()
    run(s => { s.paused = !s.paused; log(s, s.paused ? 'pause' : 'resume') }, current.paused ? '已恢复分发' : '已暂停分发')
  }
  function mode(m: Mode) {
    clearResults()
    if (m === current.mode || (personal && m === '授权自动')) return
    run(s => { s.mode = m; log(s, 'mode', { note: m }) }, '已切换到' + m)
  }
  async function loadFile(file: File) {
    const step = ++epoch.current
    setError('')
    setBusy('识别中')
    try {
      const fileData = await readMedia(file)
      if (epoch.current !== step) URL.revokeObjectURL(fileData.url)
      else setMedia(fileData)
    } catch (e) { if (epoch.current === step) setError(message(e)) }
    finally { if (epoch.current === step) setBusy('') }
  }
  async function submit() {
    if (busy || current.paused) return
    const step = ++epoch.current
    setError('')
    setBusy('匹配中')
    try {
      const a = await analyze({ text, media }, current.salt, current.contacts.flatMap(c => c.interests.map(t => t.label)))
      const data = await rank(a, current, { embed: embedTexts, rerank: judge.active.current?.rerank })
      if (step !== epoch.current) return
      // A single item may automatically reach at most the top sandbox recipient.
      const first = data.matches[0]
      if (first?.autoEligible && (!data.matches[1] || first.score - data.matches[1].score >= 8)) {
        await edit(s => { dispatch(s, a, first, first.platform, first.draft, 'auto') })
        resetInput()
        setPage('记录')
        notify('已按授权模拟发送 1 条，没有联系任何真人')
      } else { setResult(data); window.scrollTo(0, 0) }
    } catch (e) { if (step === epoch.current) setError(message(e)) }
    finally { if (step === epoch.current) setBusy('') }
  }

  async function respond(type: 'rejected' | 'accepted' | 'skipped' | 'declined', m?: Match) {
    if (!result) return
    setBusy('记录中')
    try {
      await edit(s => feedback(s, type, result.analysis, m))
      if (type === 'rejected') {
        setResult({ ...result, matches: result.matches.filter(x => x !== m) })
        notify('已记下，下次会降低相关话题的匹配分')
      } else if (type === 'declined') { setRetry(undefined); select(undefined); notify('已取消，未发送') }
      else { resetInput(); notify(type === 'accepted' ? '已记录推荐反馈' : '已跳过，未发送') }
    } catch (e) { setError(message(e)) } finally { setBusy('') }
  }
  async function commit(approval: Approval) {
    if (!selected || !result || busy) return
    const { platform, draft, reviewed, includeText, system } = approval
    const step = epoch.current
    const method = personal && !system && platform !== '抖音' && platform !== '微信'
    const popup = method ? window.open('about:blank', '_blank') : null
    if (method && !popup) { setError('浏览器阻止了新窗口，请允许弹窗后重试。'); return }
    if (popup) popup.opener = null
    setBusy('确认中')
    setError('')
    try {
      const next = structuredClone(current)
      const handoff = dispatch(next, result.analysis, selected, platform, draft, reviewed ? 'reviewed' : 'confirmed', includeText, system)
      const updated = await save(next)
      if (step !== epoch.current) { popup?.close(); return }
      setState(updated)
      broadcast?.postMessage({ scope })
      if (handoff.kind === 'link' && popup) popup.location.replace(handoff.url!)
      else if (handoff.kind === 'manual' || handoff.kind === 'system') {
        try {
          if (handoff.kind === 'system') await deviceShare(draft, media?.file)
          else await navigator.clipboard.writeText(draft)
        } catch (e) {
          if (step !== epoch.current) return
          const event = updated.events.find(e => e.id === handoff.id)!
          event.delivery = '没有发送'
          event.note = handoff.kind === 'manual' ? '未取得剪贴板权限' :
            e instanceof Error && e.name === 'AbortError' ? '已取消系统分享' : '系统分享不可用'
          setState(await save(updated))
          broadcast?.postMessage({ scope })
          throw Error(handoff.kind === 'manual' ? '请允许复制，或在文本框中长按并手动复制。' : event.note + '，已保留草稿。')
        }
      }
      if (step !== epoch.current) return
      if (personal) {
        setRetry(undefined)
        setPending({ id: handoff.id, approval, match: selected })
        select(undefined)
        window.scrollTo(0, 0)
        return
      }
      const name = current.contacts.find(c => c.id === selected.contactId)?.name
      const remaining = result.matches.filter(m => m !== selected)
      if (remaining.length) { select(undefined); setResult({ ...result, matches: remaining }) }
      else resetInput()
      notify('已模拟发送给' + name + '，未对外发送')
    } catch (e) {
      popup?.close()
      if (e instanceof Conflict) { clearResults(); setState(await openSpace(scope)) }
      setError(message(e))
    } finally { if (step === epoch.current) setBusy('') }
  }
  async function finishHandoff(delivery?: '已手动发送' | '没有发送') {
    if (!pending || !result || busy || current.paused) return
    const step = epoch.current
    setBusy('记录中')
    setError('')
    try {
      if (delivery) await edit(next => {
        const event = next.events.find(e => e.id === pending.id)
        if (!event || event.delivery) throw Error('记录已更新，请检查分享记录')
        event.delivery = delivery
      })
      if (step !== epoch.current) return
      setPending(undefined)
      if (delivery === '没有发送') {
        setRetry(pending.approval)
        select(pending.match)
        return
      }
      const remaining = result.matches.filter(m => m !== pending.match)
      if (remaining.length) setResult({ ...result, matches: remaining })
      else resetInput()
      notify(delivery ? '已记下你的确认' : '可以稍后在记录中补充结果')
    } catch (e) { setError(message(e)) }
    finally { if (step === epoch.current) setBusy('') }
  }
  async function review(choice: ReviewChoice) {
    if (!result || current.paused) return
    setBusy('复核中')
    setError('')
    const step = epoch.current
    try {
      let judgement
      if (choice.provider === '手动复核') judgement = choice.judgement
      else {
        const response = await fetch('/api/review', {
          method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(25_000),
          headers: { 'Content-Type': 'application/json', 'X-Zhiyin-Consent': 'once' },
          body: JSON.stringify(choice.input),
        })
        if (!response.ok) throw Error()
        judgement = await response.json()
      }
      const revised = applyReview(result, current, judgement, choice.provider)
      if (step === epoch.current) setResult(revised)
    } catch {
      if (step === epoch.current) setError('复核暂不可用，已保留本机结果')
      throw Error('复核失败')
    } finally { if (step === epoch.current) setBusy('') }
  }

  const person = current.contacts.find(c => c.id === selected?.contactId)
  const tab = importing ? '联系人' : inbox ? '收件箱' : page
  const ImportPage = page === 'Telegram' ? TelegramImport : XImport
  return <>
    <header className="top">
      <button className="wordmark" onClick={() => navigate('分享')}><img src={import.meta.env.BASE_URL + "art/plane.webp"} alt=""/>知音路由</button>
      <nav>{navigation.map(({ name, icon: Icon }) => <button key={name} className={tab === name ? 'active' : ''} aria-current={tab === name ? 'page' : undefined}
        onClick={() => navigate(name)}><Icon/>{name}</button>)}</nav>
      <div className="top-actions">
      {page === '平台' ? <span className="space real-platform"><i className="real"/>真实平台</span> :
        <button className="space" onClick={() => { setError(''); setDialog('space') }}><i className={personal ? 'real' : ''}/>{personal ? '我的联系人' : '虚拟联系人'}<ChevronDown/></button>}
        <button className="icon" aria-label={state.paused ? '恢复分发' : '暂停分发'} title={state.paused ? '恢复分发' : '暂停分发'} onClick={pause}>{state.paused ? <CirclePlay/> : <CirclePause/>}</button>
        <button className="icon" aria-label="设置" onClick={() => setDialog('settings')}><Gear/></button>
      </div>
    </header>
    <main>
      {state.paused && <div role="status" className="pause-banner">分发已暂停<button onClick={pause}>恢复</button></div>}
      {page === '分享' && (pending ?
        <HandoffReturn {...{ pending, busy, error }} done={finishHandoff}
          name={current.contacts.find(c => c.id === pending.match.contactId)?.name ?? '已选联系人'}/> :
        result ?
        <MatchList {...{ state, result, review, respond, busy, error }} back={clearResults} open={m => { setError(''); select(m) }}
          correct={id => {
            run(s => log(s, 'corrected', { contactId: id, topics: result.analysis.topics, fingerprints: result.analysis.fingerprints }), '已纠正推荐，未发送')
            clearResults()
          }}/> :
        <Compose {...{ state, text, media, setMedia, loadFile, submit, busy, error }} modes={() => setDialog('mode')} setText={s => { setText(s); setError('') }}/>)}
      {page === '联系人' && <Suspense fallback={<p>读取联系人…</p>}><Contacts key={scope + current.rev} state={state} edit={edit} notify={notify}
        initial={newChannel} consumed={() => setNewChannel(undefined)} showImport={navigate}/></Suspense>}
      {importing && <Suspense fallback={<p>正在打开导入页…</p>}>
        <ImportPage key={page + scope + current.rev} state={state} edit={edit} startFile={page === 'X 存档'} unlock={() => setDialog('space')}
          finish={message => { navigate('联系人'); if (message) notify(message) }}/>
      </Suspense>}
      {inbox && <Suspense fallback={<p>正在打开收件箱…</p>}>
        <Inbox key={scope} state={state} queue={queue} update={updateQueue} phone={page === '多闪'}
          switchTo={phone => navigate(phone ? '多闪' : '收件箱')}
          unlock={idea => { carry.current = idea; setDialog('space') }} open={row => {
            if (!row.ready || row.ready.rev !== current.rev || state.paused) return
            navigate('分享')
            setMedia(undefined)
            setText(row.text)
            setResult(row.ready.data)
            updateQueue(items => items.filter(item => item.id !== row.id))
          }}/>
      </Suspense>}
      {page === '平台' && <PlatformCheck paused={state.paused} shareText={text} attachment={media?.file} showImport={navigate} phone={() => navigate('多闪')} save={channel => {
        setNewChannel(channel)
        if (personal) navigate('联系人')
        else setDialog('space')
      }}/>}
      {page === '记录' && <History state={state} patch={(id, patch) => run(s => {
        const entry = s.events.find(e => e.id === id)
        if (entry) Object.assign(entry, patch)
      }, '已记录反馈')}/>}
      {page !== '分享' && <InlineError message={error}/>}
    </main>
    {selected && result && person && !dialog && <ConfirmDraft analysis={result.analysis} match={selected} file={media?.file} {...{ state, person, commit, busy, error, retry }}
      close={() => { if (!busy) void respond('declined', selected) }}/>}
    {dialog === 'space' && <SpaceSheet state={state} error={error} personalRequested={page === '平台' || (!personal && (importing || inbox))}
      close={() => { carry.current = undefined; setDialog(undefined); setNewChannel(undefined); setError('') }} unlock={unlock}/>}
    {dialog === 'mode' && <ModeSheet state={state} change={mode} close={() => setDialog(undefined)}/>}
    {dialog === 'settings' && <Settings state={state} close={() => setDialog(undefined)} open={setDialog} pause={pause}
      modelControl={<LocalModels judge={judge}/>}
      erase={async () => { await erase(current); broadcast?.postMessage({ scope }); await unlock(); notify('已清除当前空间资料') }}/>}
    {notice && <div role="status" className="toast">{notice}</div>}
  </>
}
