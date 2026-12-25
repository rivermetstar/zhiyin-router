import { useState } from 'react'
import { CircleCheck, ClipboardCopy, Send, ShieldCheck, Sparkles, TriangleAlert, UserRoundSearch } from 'lucide-react'
import { type Analysis, type Contact, type Match, type Platform, type Results, type State } from '../core/types.ts'
import { confirmationReasons, decide, eligibility } from '../core/policy.ts'
import { detectRisks } from '../core/analyze.ts'
import { adapters, prepareHandoff, prefillIssue, xDestination } from '../platforms/adapters.ts'
import { ReviewSheet, type ReviewCallback } from './ReviewSheet.tsx'
import { reviewInput, type Review } from '../core/cloud.ts'
import { Avatar, ChannelIcon, InlineError, PageTitle, Select, Sheet } from './primitives.tsx'
import { DeviceShare } from './DeviceShare.tsx'
import { useDraftCopy } from './useDraftCopy.ts'

export function MatchList({ state, result, back, open, respond, review, busy, correct, error }: {
  state: State; result: Results; back: () => void; open: (m: Match) => void
  respond: (type: 'rejected' | 'accepted' | 'skipped', m?: Match) => void
  review: ReviewCallback
  busy: string; correct: (id: string) => void; error: string
}) {
  const [input, setInput] = useState<Review>()
  const [local, setLocal] = useState(false)
  const [choose, setChoose] = useState(false)
  const [warning, setWarning] = useState('')
  const a = result.analysis
  const n = result.matches.length
  const eligible = state.contacts.filter(p => !result.matches.some(m => m.contactId === p.id) &&
    !eligibility(state, p, a, Date.now(), undefined, true) && (a.intent !== '倾诉' || (p.familiar && p.intents.includes('倾诉'))))
  const ask = async () => {
    try {
      const data = reviewInput(result, state)
      setWarning('')
      if (['localhost', '127.0.0.1'].includes(location.hostname)) {
        const status = await fetch('/api/status', { cache: 'no-store' }).then(r => r.json()).catch(() => ({}))
        setLocal(Boolean(status.local && status.deepseek))
      }
      setInput(data)
    } catch (e) { setWarning((e as Error).message) }
  }
  const summary = a.opaque ? '链接里没有足够线索。补充标题或一句话简介后再试。'
    : state.contacts.length === 0 ? '还没有联系人。可以先添加一位已授权的朋友。'
      : !a.meaning ? '未识别出足够线索，请给图片或视频加一句描述。'
        : '这次先不分享。可以补充你想聊的话题，或更新联系人的兴趣。'
  return <div className="results">
    <PageTitle title="匹配结果" back={back}/>
    <div className="summary card">
      {a.art && <img alt="" src={import.meta.env.BASE_URL + 'art/' + a.art + '.webp'}/>}
      <div><strong>{a.text || '一' + (a.format === '图片' ? '张图片' : '段视频') + ' · ' + a.meaning}</strong>
        <div className="tags">{[...a.topics.slice(0, 3), a.intent, a.emotion].map((t, i) => <span key={t + i}>{t}</span>)}</div>
        {a.links.length > 0 && <small>根据可读网址和你的描述判断，未读取原网页。</small>}
      </div>
    </div>
    {a.risks.length > 0 && <p className="caution"><TriangleAlert/>含{a.risks.join('、')}，仅在本机分析，须再次确认。</p>}
    {result.review && <p className="focus-note"><Sparkles/>{result.review.provider} · {result.review.focus}</p>}
    {n > 0 ? <>
      <div className="row between section-head"><h2>推荐给这{['', '位', '两位', '三位'][n]}朋友</h2>
        {!result.review && !a.risks.length && <button className="link-btn" onClick={ask} disabled={!!busy}><Sparkles/>深度复核</button>}
      </div>
      <InlineError message={warning && !input ? warning : error}/>
      {result.matches.map(m => {
        const c = state.contacts.find(p => p.id === m.contactId)!
        return <article key={m.contactId} className="match-card card" aria-label={c.name}>
          <div className="match-body"><Avatar contact={c}/>
            <div className="person">
              <div className="row name"><h3>{c.name}</h3><ChannelIcon platform={m.platform}/><span className="platform-text">{m.platform}</span>
                <span className="score">{m.score}% 匹配</span></div>
              <p>{m.reason}</p>
            </div>
          </div>
          {m.draft && <p className="preview">{m.draft}</p>}
          <div className="pair"><button className="secondary" disabled={!!busy} onClick={() => respond('rejected', m)}>不合适</button>
            <button className="primary" disabled={!!busy || state.paused}
              onClick={() => state.mode === '仅推荐' ? respond('accepted', m) : open(m)}>{state.mode === '仅推荐' ? '推荐合适' : '查看草稿'}</button></div>
        </article>
      })}
    </> : <div className="empty card"><UserRoundSearch/><h2>没有合适的人</h2><p>{summary}</p>
      {Object.keys(result.excluded).length > 0 && <small>{Object.entries(result.excluded).map(([t, count]) => t + ' ' + count + ' 人').join(' · ')}</small>}
      <button className="secondary" onClick={back}>返回编辑</button></div>}
    <div className="row center end-actions">
      {n > 0 && <button disabled={!!busy} onClick={() => respond('skipped')}>都不分享</button>}
      {!!eligible.length && a.topics.length > 0 && <button disabled={!!busy} onClick={() => setChoose(true)}>纠正推荐</button>}
    </div>
    <p className="caption">{result.review?.provider ?? result.model} · 匹配分表示相对适合度</p>
    {choose && <Sheet title="谁更适合这个话题？" close={() => setChoose(false)}>
      <p className="note">只调整今后的推荐，不会发送这条消息。</p>
      {eligible.map(c => <button key={c.id} className="profile-line" onClick={() => { setChoose(false); correct(c.id) }}><Avatar contact={c}/>{c.name}<small>{c.relation}</small></button>)}
    </Sheet>}
    {input && <ReviewSheet data={input} hasDeepSeek={local} close={() => { setInput(undefined); setWarning('') }}
      {...{ review, busy, error }}/> }
  </div>
}

export type Approval = { platform: Platform; draft: string; reviewed: boolean; includeText: boolean; system?: boolean }
export function ConfirmDraft({ state, person, match, analysis, close, commit, error, busy, file, retry }: {
  state: State; person: Contact; match: Match; analysis: Analysis; close: () => void
  commit: (approval: Approval) => void; error: string; busy: string; file?: File; retry?: Approval
}) {
  const [draft, setDraft] = useState(retry?.draft ?? match.draft)
  const [platform, setPlatform] = useState(retry?.platform ?? match.platform)
  const [reviewed, setReviewed] = useState(false)
  const [includeText, setInclude] = useState(retry?.includeText ?? true)
  const [chat, setChat] = useState(false)
  const demo = state.scope === 'demo'
  const account = person.channels.find(c => c.platform === platform)!
  const risk = confirmationReasons(person, match, analysis, draft)
  const check = decide(state, analysis, match, draft, platform, Date.now(), 'reviewed')
  const disabled = !!busy || check.kind === 'blocked' || (!!risk.length && !reviewed)
  const sensitive = analysis.risks.length > 0 || detectRisks(draft).length > 0
  const handoff = prepareHandoff(state.scope, account, draft, sensitive, includeText)
  const manual = handoff.kind === 'manual'
  const issue = prefillIssue(platform, draft)
  const { box, waiting, ready, copied, note, copy } = useDraftCopy(draft, JSON.stringify([platform, includeText]), disabled)
  const needsCopy = handoff.kind === 'link' && !handoff.prefilled && !ready
  const x = platform === 'X' ? xDestination(account.account) : undefined
  const label = demo ? chat ? '模拟发送' : '打开模拟聊天' : manual ? '复制草稿' :
    x === 'profile' ? '打开 X 主页' : x ? '打开 X 私信' : '打开 ' + platform
  const changeDraft = (s: string) => { setDraft(s); setReviewed(false) }
  const options = person.channels.filter(c => c.enabled).map(c => c.platform)
  return <Sheet title={chat ? '模拟聊天' : '确认草稿'} close={close}>
    <div className="recipient"><Avatar contact={person}/><div><h3>{person.name}</h3>
      {!demo && <small dir="ltr">{account.x?.handle && account.x.handle + ' · '}{account.account}</small>}</div>{chat && <ChannelIcon platform={platform}/>}</div>
    {!chat && <div className="select-channel"><ChannelIcon platform={platform}/>
      <Select label="发送渠道" options={options} value={platform} change={p => { setPlatform(p); setReviewed(false) }}/>
    </div>}
    {chat && <div className="chat-empty">这是与{person.name}的模拟对话</div>}
    <textarea ref={box} maxLength={3600} className="draft" aria-label="消息草稿" value={draft} onChange={e => changeDraft(e.target.value)}/>
    <p className="note with-icon"><ShieldCheck/>{demo ? '模拟聊天，不会发送真实消息' :
      x === 'compose' ? '将用数字 ID 尝试打开私信。请核对收件人。若未打开，可在 X 中搜索对方，再粘贴草稿。' : adapters[platform].description}</p>
    {analysis.hasFile && <p className="note">打开聊天时只带文字。请手动添加原文件，或查看下方的系统分享选项。</p>}
    {risk.length > 0 && <label className="check caution"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)}/>
      {risk.join('、')}。我已核对收件人和内容。</label>}
    {!demo && !manual && <>
      {issue && <p className="note">{issue}</p>}
      {adapters[platform].supportsDraft && !sensitive && !issue && <label className="check"><input type="checkbox" checked={includeText} onChange={e => setInclude(e.target.checked)}/>
        允许把草稿放进平台链接，网址可能留在浏览记录中</label>}
      {!handoff.prefilled && <p className="note">链接不含正文，请复制后粘贴到聊天。</p>}
      <button className="secondary wide" disabled={disabled || waiting} onClick={() => copy()}>
        {copied ? <CircleCheck/> : <ClipboardCopy/>}{copied ? '已复制' : '复制草稿'}</button>
      {note && <small className="copy-result" role="status">{note}</small>}
    </>}
    <InlineError message={check.kind === 'blocked' ? check.reason : error}/>
    <button className="primary wide" disabled={disabled || waiting} onClick={async () => {
      if (needsCopy && !await copy(true)) return
      if (demo && !chat) setChat(true)
      else commit({ platform, draft, reviewed, includeText })
    }}><Send/>{waiting ? '正在复制' : needsCopy ? '复制并' + label : label}</button>
    {!demo && platform !== 'X' && <DeviceShare key={platform + draft} text={draft} file={file} disabled={disabled || waiting}
      open={() => commit({ platform, draft, reviewed, includeText: false, system: true })}/>}
  </Sheet>
}
