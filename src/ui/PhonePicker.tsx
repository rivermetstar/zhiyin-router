import { useLayoutEffect, useRef, useState } from 'react'
import { Contact, FileText } from 'lucide-react'
import { deviceContacts, fullNumber, readCard, selectNumber } from '../platforms/contactNumber.ts'
import { InlineError, Sheet } from './primitives.tsx'

export function PhonePicker({ useNumber, close }: { useNumber: (number: string) => void; close: () => void }) {
  const picker = deviceContacts()
  const file = useRef<HTMLInputElement>(null)
  const generation = useRef(0)
  const [values, set] = useState<string[]>([])
  const [code, setCode] = useState('')
  const [error, show] = useState('')
  const [busy, wait] = useState(false)
  useLayoutEffect(() => () => { generation.current++ }, [])
  const choose = async (read: () => Promise<string[]>) => {
    const id = ++generation.current
    show(''); set([]); setCode(''); wait(true)
    try {
      const numbers = await read()
      if (id === generation.current) set(numbers)
    } catch (e) {
      if (id === generation.current) show(e instanceof DOMException ?
        e.name === 'AbortError' ? '已取消，没有填入号码。' : '未获准读取，请手动填写或选一张名片。' :
        e instanceof Error ? e.message : '没有读到号码，请手动填写。')
    } finally { if (id === generation.current) wait(false) }
  }
  const local = values.some(n => !n.startsWith('+'))
  return <Sheet title="选一个号码" close={close}>
    <p className="note">只选一位已获准联系的朋友。号码在本机处理，点选后只填入试连框，不会保存或发送。</p>
    {picker && <button className="secondary wide" disabled={busy} onClick={() => choose(() => selectNumber(picker))}>
      <Contact/>从手机选择一人
    </button>}
    <button className="secondary wide" disabled={busy} onClick={() => file.current?.click()}><FileText/>选一张 .vcf 名片</button>
    <input hidden ref={file} type="file" accept=".vcf,text/vcard,text/x-vcard" aria-label="本机名片" onChange={e => {
      const item = e.target.files?.[0]
      e.target.value = ''
      if (item) void choose(() => readCard(item))
    }}/>
    <p className="note">可在手机通讯录中分享单个联系人，将名片存到文件后选择。只提取电话，不会联网上传。</p>
    <InlineError message={error}/>
    {busy && <p className="note" role="status">等待选择号码…</p>}
    {local && <label>补充国家或地区码
      <input inputMode="tel" maxLength={4} value={code} autoComplete="off" placeholder="如 +86 或 +1" onChange={e => setCode(e.target.value)}/>
    </label>}
    {values.length > 0 && <p className="note">请核对完整号码，点选一个填入。</p>}
    {values.map(n => {
      const number = fullNumber(n, code)
      return <button className="choice" key={n} disabled={!number} onClick={() => number && useNumber(number)}>
        <span>{number || n}{!number && <small>{!n.startsWith('+') && !code ? '需要国家或地区码' : '号码不完整或格式有误'}</small>}</span>
      </button>
    })}
  </Sheet>
}
