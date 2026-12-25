import { useEffect, useState } from 'react'
import { ChevronRight, CirclePlus, Search, Upload, ShieldCheck } from 'lucide-react'
import type { Edit } from '../App.tsx'
import { blankContact, merge, parseInterests, readImport, saveContact } from '../core/contacts.ts'
import { log } from '../core/actions.ts'
import { DAY, DEPTHS, FORMATS, INTENTS, PLATFORMS, type Channel, type Contact, type State } from '../core/types.ts'
import { adapters, sameAccount } from '../platforms/adapters.ts'
import { telegramAddress } from '../platforms/telegram-import.ts'
import { allowImported, newImported, type ImportPlatform } from '../platforms/imported.ts'
import { ImportChoices } from './ImportChoices.tsx'
import { Avatar, ChannelIcon, InlineError, PageTitle, Select, Sheet } from './primitives.tsx'

function Toggles<T extends string>({ title, values, selected, update }: {
  title: string; values: readonly T[]; selected: T[]; update: (value: T[]) => void
}) {
  return <fieldset><legend>{title}</legend><div className="picks">
    {values.map(v => <button key={v} type="button" aria-pressed={selected.includes(v)}
      onClick={() => update(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v])}>{v}</button>)}
  </div></fieldset>
}

export default function Contacts({ state, edit, notify, initial, consumed, showImport }: {
  state: State; edit: Edit; notify: (s: string) => void; initial?: Channel; consumed: () => void
  showImport: (platform: ImportPlatform) => void
}) {
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(50)
  const [contact, setContact] = useState<Contact>()
  const [pending, setPending] = useState<Contact[]>()
  const [matching, showMatching] = useState<ImportPlatform>()
  const platforms: ImportPlatform[] = ['Telegram', 'X']
  const [error, setError] = useState('')
  const [consent, setConsent] = useState(false)
  useEffect(() => {
    if (!initial || state.scope !== 'personal') return
    const saved = state.contacts.find(c => c.channels.some(ch => sameAccount(ch, initial)))
    setContact(saved ?? { ...blankContact(), channels: [initial], preferred: initial.platform })
    consumed()
  }, [initial, state, consumed])
  const contacts = state.contacts.filter(c => [c.name, c.nickname, c.question, ...c.channels.flatMap(ch => [ch.platform, ch.account, ch.x?.handle]),
    ...c.interests.map(t => t.label)].join(' ').toLowerCase().includes(text.toLowerCase().trim()))
  const view = (c: Contact) => { setError(''); setContact(c) }
  async function apply(mutate: (s: State) => void, success: string) {
    try {
      await edit(mutate)
      notify(success)
      setContact(undefined)
      setError('')
      setPending(undefined)
    } catch (e) { setError((e as Error).message) }
  }
  return <div className="contacts">
    <PageTitle title="联系人"/>
    <div className="row between search-row">
      <label className="search"><Search/><input type="search" aria-label="搜索联系人" placeholder="搜索名字、话题或平台" value={text} onChange={e => { setText(e.target.value); setLimit(50) }}/></label>
      <button className="secondary" onClick={() => { setError(''); setPending([]); setConsent(false) }}><Upload/>导入</button>
      <button className="primary" onClick={() => view(blankContact())}><CirclePlus/>添加</button>
    </div>
    <p className="note">{state.scope === 'demo' ? '这里仅供模拟，资料未加密。真实账号请在右上角切换到“我的联系人”后再添加。' : '只添加获准联系的账号。点击一位朋友可关联多个平台或合并身份。'}</p>
    {state.scope === 'personal' && state.xPending && <button className="tg-fresh" onClick={() => showImport('X')}>
      <ChannelIcon platform="X"/><span>加密待导入 · {state.xPending.rows.length} 位<small>返回 X 导入页继续核对</small></span><ChevronRight/>
    </button>}
    {state.scope === 'personal' && platforms.map(platform => {
      const fresh = state.contacts.filter(c => newImported(c, platform))
      return fresh.length ? <button className="tg-fresh" key={platform} onClick={() => showMatching(platform)}>
        <ChannelIcon platform={platform}/>
        <span>{fresh.length} 位新朋友尚未参与匹配<small>一起设置兴趣和联系权限</small></span><ChevronRight/>
      </button> : null
    })}
    {matching && <AllowMatching platform={matching} people={state.contacts.filter(c => newImported(c, matching))}
      edit={edit} close={() => showMatching(undefined)} notify={notify}/>}
    <div className="card collection">
      {!contacts.length && <div className="empty"><p>{text ? '没有找到相关联系人' : '先添加一位愿意和你交流的朋友'}</p>
        {!text && platforms.map(p => <button key={p} className="text-btn" onClick={() => showImport(p)}><ChannelIcon platform={p} decorative/><span>从 {p} 批量导入</span></button>)}
      </div>}
      {contacts.slice(0, limit).map(c => {
        const tg = c.channels.find(ch => ch.telegram)
        const x = c.channels.find(ch => ch.x)?.x
        return <button key={c.id} className="profile-line" onClick={() => view(c)}>
        <Avatar contact={c}/><span className="grow"><b>{c.name}</b><small>{[tg && telegramAddress(tg), x && (x.handle || '仅有 X ID · 请核对身份'), c.relation, ...c.interests.filter(t => t.level === '长期').map(t => t.label)].filter(Boolean).join(' · ')}</small></span>
        <span className="platform-list">{!c.allowed || !c.channels.some(ch => ch.enabled) ? <small>已停用</small> :
          c.channels.filter(ch => ch.enabled).map(ch => <ChannelIcon key={ch.platform} platform={ch.platform}/>)}</span>
        <ChevronRight/>
      </button>})}
      {contacts.length > limit && <button className="text-btn" onClick={() => setLimit(limit + 50)}>继续显示 · 共 {contacts.length} 位</button>}
    </div>
    {contact && <Editor state={state} original={contact} apply={apply} error={error} close={() => setContact(undefined)}/>}
    {pending && <Sheet title="导入联系人" close={() => setPending(undefined)}>
      {platforms.map(p => <button key={p} className="secondary wide" onClick={() => showImport(p)}><ChannelIcon platform={p} decorative/><span>从 {p} 批量导入</span></button>)}
      <h3 className="sub">自定义名册</h3>
      <p className="note">仅导入自己整理的 JSON 名册。不会解析整段聊天。每批最多 100 位，导入后默认停用所有渠道。</p>
      <a className="download" href={import.meta.env.BASE_URL + "contacts.example.json"} download>下载格式示例</a>
      <input aria-label="选择 JSON 名册" type="file" accept=".json" onChange={async e => {
        const file = e.target.files?.[0]
        if (!file) return
        setPending([]); setConsent(false)
        try {
          if (file.size > 256000) throw Error('请选择小于 256 KB 的名册')
          setPending(readImport(await file.text(), state)); setError('')
        } catch (e) { setError(e instanceof SyntaxError ? '文件不是有效的 JSON' : (e as Error).message) }
      }}/>
      {pending.length > 0 && <p className="note">{pending.map(p => p.name).join('、')}</p>}
      <label className="check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>这些资料已获授权，仅在本机使用。</label>
      <InlineError message={error}/>
      <button className="primary wide" disabled={!consent || !pending.length} onClick={() => apply(s => {
        pending.forEach(c => saveContact(s, c)); log(s, 'imported', { note: pending.length + ' 位，默认停用' })
      }, '已导入，请逐人启用')}>确认导入 {pending.length} 位</button>
    </Sheet>}
  </div>
}

function AllowMatching({ people, platform, edit, close, notify }: {
  people: Contact[]; platform: ImportPlatform; edit: Edit; close: () => void; notify: (message: string) => void
}) {
  const [selected, select] = useState(new Set<Contact>())
  const [labels, setLabels] = useState('')
  const [consent, agree] = useState(false)
  const [busy, saving] = useState(false)
  const [error, fail] = useState('')
  const commit = async () => {
    if (busy || !selected.size || !consent) return
    saving(true)
    try {
      const ids = new Set([...selected].map(c => c.id))
      await edit(s => allowImported(s, platform, ids, labels, consent))
      notify('已启用 ' + ids.size + ' 位朋友，分享前仍需确认')
      close()
    } catch (e) { fail((e as Error).message); saving(false) }
  }
  return <Sheet title="选择参与匹配的朋友" close={close}>
    <p className="note">仅列出新导入且有 {platform} {platform === 'X' ? '用户名' : '账号'}的朋友。启用后可以推荐给你，发消息前仍需逐次确认。</p>
    <ImportChoices items={people} selected={selected} account={c => c.channels[0].account} disabled={busy}
      address={platform === 'X' ? c => c.channels[0].x!.handle! : undefined}
      detail={c => c.interests.map(i => i.label).join('、') || '待补兴趣'} change={next => { select(next); agree(false); fail('') }}/>
    <label>补充共同兴趣<input value={labels} disabled={busy} maxLength={150} placeholder="如摄影、旅行，已有兴趣可留空"
      onChange={e => { setLabels(e.target.value); agree(false); fail('') }}/></label>
    <label className="check"><input type="checkbox" checked={consent} disabled={!selected.size || busy}
      onChange={e => agree(e.target.checked)}/>我已核对所选账号并获准通过 {platform} 联系这些朋友</label>
    <InlineError message={error}/>
    <button className="primary wide" onClick={commit} disabled={!consent || busy || !selected.size}>启用 {selected.size} 位参与匹配</button>
  </Sheet>
}

function Editor({ state, original, apply, close, error }: {
  state: State; original: Contact; apply: (mutate: (s: State) => void, ok: string) => Promise<void>; close: () => void; error: string
}) {
  const exists = state.contacts.some(p => p.id === original.id)
  const [c, set] = useState(original)
  const [view, page] = useState<'edit' | 'merge' | 'delete' | 'grant'>('edit')
  const labels = (level: string) => c.interests.filter(t => t.level === level && (!t.until || t.until > Date.now())).map(t => t.label).join('、')
  const [long, setLong] = useState(labels('长期'))
  const [recent, setRecent] = useState(labels('近期'))
  const [negative, setNegative] = useState(labels('不感兴趣'))
  const [from, setFrom] = useState('')
  const [grantTopics, setGrantTopics] = useState<string[]>([])
  const [max, setMax] = useState(1)
  const [platform, setPlatform] = useState(original.preferred)
  const granted = state.grants.find(g => g.contactId === c.id && g.expiresAt > Date.now())
  const available = original.channels.filter(ch => ch.enabled)
  const patch = (delta: Partial<Contact>) => set(old => ({ ...old, ...delta }))
  const submit = () => apply(s => {
    saveContact(s, { ...c, interests: parseInterests(long, recent, negative, c.interests) })
    log(s, exists ? 'changed' : 'created', { contactId: c.id })
  }, '联系人已保存')
  const field = (key: 'nickname' | 'name' | 'question' | 'shared' | 'relation', title: string, hint: string) =>
    <label>{title}<input value={c[key]} maxLength={['name', 'nickname'].includes(key) ? 30 : 180} onChange={e => patch({ [key]: e.target.value })} placeholder={hint}/></label>
  return <Sheet title={view === 'edit' ? exists ? '编辑联系人' : '添加联系人' : view === 'merge' ? '合并身份' : view === 'delete' ? '删除联系人' : '授权自动模拟'} close={close}>
    {view === 'edit' && <>
      {original.channels.some(ch => ch.telegram) && !original.allowed &&
        <p className="note">从 Telegram 导入。请核对账号、补充兴趣并开启联系权限。仅有数字 ID 时还需填写用户名或国际号码。</p>}
      {original.channels.map(ch => ch.x && <p className="note" key="x">
        从 X 导入 · {ch.x.handle || '仅有数字 ID，请核对身份并填写名字'}。请确认账号、兴趣和联系权限。
        {/^[1-9]\d{0,19}$/.test(ch.x.userId) && <a target="_blank" rel="noopener noreferrer"
          href={'https://x.com/intent/user?user_id=' + ch.x.userId}>在 X 核对身份</a>}
      </p>)}
      <div className="pair">{field('name', '名字', '联系人名字')}{field('nickname', '称呼', '草稿中怎么叫对方')}</div>
      <label>长期兴趣<input placeholder="认知科学、AI 与人、旅行" value={long} onChange={e => setLong(e.target.value)}/></label>
      {field('question', '喜欢讨论的问题', '例如 AI 如何影响独立思考')}
      <details><summary>近期兴趣、关系和偏好</summary>
        <label>近期兴趣（14 天）<input value={recent} onChange={e => setRecent(e.target.value)}/></label>
        <label>不感兴趣<input value={negative} onChange={e => setNegative(e.target.value)}/></label>
        {field('relation', '关系', '例如大学同学')}{field('shared', '共同经历', '一起参加过读书会')}
        <Toggles title="交流意图" selected={c.intents} values={INTENTS} update={intents => patch({ intents })}/>
        <Toggles title="内容形式" selected={c.formats} values={FORMATS} update={formats => patch({ formats })}/>
        <label>偏好深度<Select label="偏好深度" value={c.depth} options={DEPTHS} change={depth => patch({ depth })}/></label>
      </details>
      <h3 className="sub">平台账号</h3>
      <p className="note">可关联多个账号，勾选允许使用的渠道。</p>
      {PLATFORMS.map(p => {
        const channel = c.channels.find(ch => ch.platform === p)
        return <div key={p} className="channel-field">
          <input type="checkbox" aria-label={'允许使用' + p} disabled={!channel?.account} checked={channel?.enabled ?? false}
            onChange={e => patch({ channels: c.channels.map(ch => ch.platform === p ? { ...ch, enabled: e.target.checked } : ch) })}/>
          <ChannelIcon platform={p}/><label>{adapters[p].field}
            <input value={channel?.account ?? ''} maxLength={p === 'X' ? 200 : 64} placeholder={adapters[p].hint} onChange={e => {
              const account = e.target.value
              const channels = c.channels.filter(ch => ch.platform !== p)
              const prior = original.channels.find(ch => ch.platform === p)
              if ((prior?.telegram && (!prior.account || !account || adapters[p].normalize(account) === prior.account)) ||
                  (prior?.x && adapters[p].normalize(account) === prior.account)) {
                channels.push({ ...prior, account, enabled: !!account && !!channel?.enabled })
              } else if (account) channels.push({ platform: p, account, enabled: channel?.enabled ?? true })
              patch({ channels, preferred: c.channels.length ? c.preferred : p })
            }}/>
          </label>
        </div>
      })}
      <div className="pair">
        <label>首选渠道<Select label="首选渠道" options={c.channels.length ? c.channels.map(ch => ch.platform) : PLATFORMS} value={c.preferred} change={preferred => patch({ preferred })}/></label>
        <label>每 7 天最多（次）<input type="number" min="1" max="20" value={c.weeklyLimit} onChange={e => patch({ weeklyLimit: Number(e.target.value) })}/></label>
      </div>
      <label className="check"><input type="checkbox" checked={c.allowed} onChange={e => patch({ allowed: e.target.checked })}/>我已获准联系此人，允许参与匹配</label>
      {exists && <label className="check"><input type="checkbox" checked={c.familiar} onChange={e => patch({ familiar: e.target.checked })}/>已核实身份，属于熟悉的朋友</label>}
      {granted && <p className="note">保存修改将撤销已有的自动授权。</p>}
      <InlineError message={error}/>
      <button className="primary wide" onClick={submit}>保存联系人</button>
      {exists && <div className="row center extra">
        {state.scope === 'demo' && original.allowed && original.familiar && available.length > 0 && <button onClick={() => page('grant')}>{granted ? '管理授权' : '授权自动模拟'}</button>}
        <button onClick={() => page('merge')}>合并身份</button>
        <button className="danger" onClick={() => page('delete')}>删除</button>
      </div>}
    </>}
    {view === 'merge' && <>
      <p className="note">选中另一个账号并确认属于{original.name}。保留主资料，合并兴趣和记录，采用更严格的权限与频率，撤销自动授权。</p>
      <select aria-label="要合并的联系人" value={from} onChange={e => setFrom(e.target.value)}><option value="">选择联系人</option>
        {state.contacts.filter(p => p.id !== c.id).map(p => <option key={p.id} value={p.id}>{p.name} · {p.channels.map(ch => ch.platform).join(' / ')}</option>)}</select>
      <button className="primary wide" disabled={!from} onClick={() => apply(s => {
        merge(s, c.id, from); log(s, 'merged', { contactId: c.id })
      }, '已合并身份')}>确认是同一人并合并</button>
    </>}
    {view === 'grant' && <>
      <p className="note with-icon"><ShieldCheck/>只用于虚拟联系人{original.name}，有效期 7 天。先选定平台和所有允许话题，在分享页切换至授权自动模式后生效。</p>
      {granted && <p className="note">当前允许 {granted.platform} · {granted.topics.join('、')} · 每 7 天 {granted.maxWeekly} 次</p>}
      <label>平台<Select label="授权平台" value={platform} options={available.map(ch => ch.platform)} change={setPlatform}/></label>
      <Toggles title="允许的全部话题" values={original.interests.filter(i => i.level === '长期').map(i => i.label)} selected={grantTopics} update={setGrantTopics}/>
      <label>每 7 天最多（次）<input type="number" min="1" max={original.weeklyLimit} value={max} onChange={e => setMax(Number(e.target.value))}/></label>
      <button className="primary wide" disabled={!grantTopics.length || !Number.isInteger(max) || max < 1 || max > original.weeklyLimit || !available.some(ch => ch.platform === platform)} onClick={() => apply(s => {
        s.grants = s.grants.filter(g => g.contactId !== c.id)
        s.grants.push({ contactId: c.id, platform, account: available.find(ch => ch.platform === platform)!.account,
          topics: grantTopics, maxWeekly: max, expiresAt: Date.now() + 7 * DAY })
        log(s, 'grant', { contactId: c.id, platform, topics: grantTopics })
      }, '已授权 7 天，仅模拟')}>确认授权 7 天</button>
      {granted && <button className="danger secondary wide" onClick={() => apply(s => {
        s.grants = s.grants.filter(g => g.contactId !== c.id); log(s, 'revoke', { contactId: c.id })
      }, '授权已撤销')}>撤销授权</button>}
    </>}
    {view === 'delete' && <>
      <p>确定删除{original.name}的资料、反馈、历史和全部授权吗？</p>
      <button className="danger secondary wide" onClick={() => apply(s => {
        s.contacts = s.contacts.filter(p => p.id !== c.id)
        s.events = s.events.filter(e => e.contactId !== c.id)
        s.grants = s.grants.filter(g => g.contactId !== c.id)
        log(s, 'removed')
      }, '资料已删除')}>确认删除</button>
    </>}
    {view !== 'edit' && <><InlineError message={error}/><button className="text-btn" onClick={() => page('edit')}>返回编辑</button></>}
  </Sheet>
}
