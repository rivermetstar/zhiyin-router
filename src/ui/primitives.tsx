import { useEffect, useRef, type ReactNode } from 'react'
import { X, ChevronDown, ArrowLeft } from 'lucide-react'
import type { Contact, Platform } from '../core/types.ts'

export function Sheet({ title, close, children, className = '' }: {
  title: string; close: () => void; children: ReactNode; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className={className} aria-label={title}
    onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === ref.current) close() }}>
    <div className="sheet">
      <header className="sheet-heading"><h2>{title}</h2><button type="button" className="icon" aria-label="关闭" onClick={close}><X /></button></header>
      {children}
    </div>
  </dialog>
}

export function Flight({ small = false }: { small?: boolean }) {
  return <span className={'flight' + (small ? ' small' : '')} aria-hidden="true">
    <svg viewBox="0 0 400 140" fill="none">
      <path d="M3 137 C47 94 103 131 151 80 C184 43 117 34 108 67 C98 105 203 121 289 68" stroke="currentColor" strokeWidth="1.2" strokeDasharray="8 6" />
    </svg>
    <img src={import.meta.env.BASE_URL + "art/plane.webp"} alt="" />
  </span>
}
export function PageTitle({ title, back }: { title: string; back?: () => void }) {
  return <div className="page-title">
    {back && <button aria-label="返回编辑" className="icon" onClick={back}><ArrowLeft/></button>}
    <h1>{title}</h1><Flight small/>
  </div>
}
export function Avatar({ contact }: { contact: Contact }) {
  return contact.avatar != null ? <img className="avatar" src={import.meta.env.BASE_URL + 'art/avatar-' + contact.avatar + '.webp'} alt=""/> :
    <span aria-hidden="true" className="avatar letter">{Array.from(contact.name)[0]}</span>
}

export function ChannelIcon({ platform, decorative }: { platform: Platform; decorative?: boolean }) {
  return <span className={'brand-icon p-' + platform} aria-hidden={decorative} aria-label={decorative ? undefined : platform} title={platform} role="img">
    {platform === 'Telegram' ? <svg viewBox="0 0 24 24"><path fill="white" d="M4 11.2 19 5.3c1.3-.5 1.7.2 1.4 1.7l-2.5 12c-.2 1.1-.9 1.2-1.7.6l-5.1-3.9-2.5 2.4-.4-4L17 8.2 7 13.1l-3-.9q-1-.4 0-1"/></svg>
      : platform === 'WhatsApp' ? <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.65"><path d="M5.1 16.5A8 8 0 1 1 8 19l-4.4 1.3z"/><path fill="white" stroke="none" d="M7.6 8.5c.5-1.3 1.8-1.8 2.4-.9l1 2.3c.3.9-1.4 1.1-1 1.9.6 1.1 1.5 2 2.6 2.4.8.4 1.3-1.3 2-1l2.1 1c1.5.8-.3 2.8-1.6 2.8-3.4 0-8.5-5.3-7.5-8.5"/></svg>
        : platform === 'X' ? '𝕏' : platform.slice(0, 1)}
  </span>
}

export function Select<T extends string>({ label, options, value, change }: {
  label: string; options: readonly T[]; value: T; change: (value: T) => void
}) {
  return <span className="select"><select aria-label={label} value={value} onChange={e => change(e.target.value as T)}>
    {options.map(o => <option key={o} value={o}>{o}</option>)}
  </select><ChevronDown size={17}/></span>
}

export function InlineError({ message }: { message: string }) {
  return message && <p className="error" role="alert">{message}</p>
}
