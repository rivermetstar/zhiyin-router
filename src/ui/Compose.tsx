import { useRef, useState } from 'react'
import { ArrowUpLeft, ImageIcon, Link2, RefreshCw, ShieldCheck, Sparkles, X, LoaderCircle, ChevronDown } from 'lucide-react'
import { ideas, artwork } from '../data/demo.ts'
import type { Media, State } from '../core/types.ts'
import { Flight, Sheet, InlineError } from './primitives.tsx'

export function Compose({ state, text, setText, media, setMedia, loadFile, busy, submit, modes, error }: {
  state: State; text: string; setText: (t: string) => void; media?: Media; setMedia: (m?: Media) => void
  loadFile: (f: File) => void; busy: string; submit: () => void; modes: () => void; error: string
}) {
  const [group, setGroup] = useState(0)
  const [link, setLink] = useState<string>()
  const [linkTitle, setLinkTitle] = useState('')
  const [warn, setWarn] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const appendLink = () => {
    try {
      const url = new URL((link ?? '').trim())
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error()
      setText([text.trim(), linkTitle.trim(), link?.trim()].filter(Boolean).join('\n').slice(0, 3000))
      setLink(undefined)
      setLinkTitle('')
      requestAnimationFrame(() => box.current?.focus())
    } catch { setWarn('请填写完整的 HTTP 或 HTTPS 链接') }
  }
  return <div className="home">
    <div className="welcome">
      <Flight/>
      <h1>想分享点什么？</h1>
      <p>写下一句话或粘贴链接，找到想和你聊的人。</p>
    </div>
    <section className="composer" aria-label="分享内容" onDrop={e => {
      if (e.dataTransfer.files[0]) { e.preventDefault(); if (!busy) loadFile(e.dataTransfer.files[0]) }
    }} onDragOver={e => e.preventDefault()}>
      <textarea aria-label="想分享的内容" ref={box} value={text} disabled={!!busy} maxLength={3000}
        placeholder="在这里写下想法，或粘贴链接…" onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() } }}
        onPaste={e => { const image = e.clipboardData.files[0]; if (image) { e.preventDefault(); loadFile(image) } }} />
      {media && <div className="attachment">
        {media.type === '图片' ? <img src={media.url} alt="待分享的图片"/> : <video muted src={media.url} controls playsInline/>}
        <div><b>{media.type} · 仅本机分析</b>
          <input aria-label="修改识别线索" maxLength={120} value={media.tags.join('、')} placeholder="补充线索，如徒步、日落"
            onChange={e => setMedia({ ...media, tags: e.target.value.split('、') })}/>
          <small>可修改识别线索，原文件需在聊天中手动添加。</small></div>
        <button aria-label="移除附件" className="icon" onClick={() => setMedia()}><X/></button>
      </div>}
      <div className="tools">
        <button aria-label="添加链接" title="添加链接" disabled={!!busy} className="icon" onClick={() => { setWarn(''); setLink('') }}><Link2/></button>
        <button aria-label="添加图片或视频" title="添加图片或视频" disabled={!!busy} className="icon" onClick={() => file.current?.click()}><ImageIcon/></button>
        <input type="file" ref={file} hidden accept="image/jpeg,image/png,image/gif,image/webp,image/avif,video/mp4,video/webm,video/quicktime" onChange={e => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = '' }}/>
        <span className="divider"/>
        <button className="mode" disabled={!!busy} onClick={modes}>{state.mode}<ChevronDown/></button>
        <button className="primary match" disabled={!!busy || state.paused} onClick={submit}>
          {busy ? <LoaderCircle className="spin"/> : <Sparkles fill="currentColor" strokeWidth={1}/>}
          {busy || (state.paused ? '已暂停' : '匹配知音')}
        </button>
      </div>
    </section>
    <InlineError message={error}/>
    <section className="ideas">
      <div className="row between"><h2>试试这些想法</h2>
        <button className="muted" disabled={!!busy} onClick={() => setGroup((group + 1) % ideas.length)}><RefreshCw/>换一组</button>
      </div>
      {ideas[group].map((idea, i) => <button className="idea" key={idea} disabled={!!busy}
        onClick={() => { setText(idea); box.current?.focus() }}>
        <img alt="" src={import.meta.env.BASE_URL + 'art/' + artwork[i] + '.webp'}/><span>{idea}</span><ArrowUpLeft/>
      </button>)}
    </section>
    <footer><ShieldCheck/>{state.scope === 'demo' ? '仅在本机分析 · 虚拟联系人不会收到真实消息' : '默认本机分析 · 聊天中由你发送'}</footer>
    {link !== undefined && <Sheet title="添加链接" close={() => setLink(undefined)}>
      <label>链接<input type="url" inputMode="url" autoFocus placeholder="https://" value={link} onChange={e => setLink(e.target.value)} maxLength={2048}/></label>
      <label>标题或一句话简介<input placeholder="文章、视频讲了什么？" value={linkTitle} maxLength={300} onChange={e => setLinkTitle(e.target.value)}/></label>
      <p className="note">不会访问链接。我们会根据你写的内容和网址中的可读文字进行匹配。</p>
      <InlineError message={warn}/><button className="primary wide" onClick={appendLink}>插入链接</button>
    </Sheet>}
  </div>
}
