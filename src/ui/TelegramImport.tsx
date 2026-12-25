import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, CircleCheck, FileJson, LockKeyhole, Upload } from 'lucide-react'
import type { State } from '../core/types.ts'
import type { Edit } from '../App.tsx'
import {
  maxExportBytes, previewTelegram, readTelegramExport, saveTelegram,
  type TelegramPreview, type TelegramRow,
} from '../platforms/telegram-import.ts'
import { ChannelIcon, InlineError, PageTitle } from './primitives.tsx'
import { desktopEnabled, devicesNote, TelegramLogin } from './TelegramLogin.tsx'
import { ImportPreview } from './ImportPreview.tsx'
import { onDesktop } from '../platforms/desktop.ts'

type Preview = TelegramPreview & { source: '示例' | '文件' | '扫码'; checkDevices: boolean }
type Props = { state: State; edit: Edit; unlock: () => void; finish: (message?: string) => void }
const demo: TelegramRow[] = [
  { user_id: 1, first_name: '小野', phone_number: '+1 202 555 0103' },
  { user_id: 2, first_name: '夏安', phone_number: '+1 202 555 0119' },
  { user_id: 3, first_name: '林舟' },
  { user_id: 1, first_name: '小野', phone_number: '+12025550103' },
]
const errorText = (e: unknown) => e instanceof Error && !(e instanceof DOMException) ? e.message : '无法读取文件，请重新选择。'

export default function TelegramImport({ state, edit, unlock, finish }: Props) {
  const personal = state.scope === 'personal'
  const [enabled, setEnabled] = useState(false)
  const [method, switchTo] = useState<'scan' | 'file'>()
  const [preview, show] = useState<Preview>()
  const [error, fail] = useState('')
  const [busy, reading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let alive = true
    void desktopEnabled().then(available => { if (alive) setEnabled(available) })
    return () => { alive = false }
  }, [])

  const open = (source: Preview['source'], rows: TelegramRow[], checkDevices = false) => {
    if (source !== '示例' && !personal) return
    try {
      // The walkthrough never compares fictional identities with a real address book.
      const result = previewTelegram(rows, source === '示例' ? { ...state, contacts: [] } : state)
      show({ ...result, source, checkDevices })
      fail('')
      window.scrollTo(0, 0)
    } catch (e) { fail(errorText(e) + (checkDevices ? devicesNote : '')) }
  }
  async function load(item: File) {
    if (!personal || busy) return
    reading(true)
    fail('')
    switchTo('file')
    try {
      if (item.size > maxExportBytes) throw Error('文件超过 8 MB，请只导出联系人列表。')
      const rows = readTelegramExport(await item.text())
      open('文件', rows)
    } catch (e) { fail(errorText(e)) }
    finally { reading(false) }
  }
  const qr = enabled && method !== 'file'
  return <div className="tg-import">
    <PageTitle title="导入联系人"/>
    {preview ? <ImportPreview platform="Telegram" preview={preview} demo={preview.source === '示例'} edit={edit} finish={finish}
      save={saveTelegram} account={row => row.account} back={() => { show(undefined); fail(''); window.scrollTo(0, 0) }}>
      {preview.checkDevices ? <p role="alert" className="caution">未能确认退出。{devicesNote}</p> :
        preview.source === '扫码' && <p className="note with-icon"><CircleCheck/>已退出本次 Telegram 登录，尚未保存联系人。</p>}
    </ImportPreview> : <>
      {qr ? <TelegramLogin personal={personal} unlock={unlock} done={(rows, warning) => open('扫码', rows, warning)} change={() => switchTo('file')}/> :
        <section className="card tg-start">
          <div className="tg-title">
            <ChannelIcon platform="Telegram"/>
            <div><h2>从 Telegram 批量导入</h2><small>免开发者账号 · 只保存在本机</small></div>
          </div>
          <ol className="tg-steps">
            <li><div><b>在电脑上导出联系人</b>
              <p>打开 <a href="https://desktop.telegram.org/" target="_blank" rel="noopener noreferrer">Telegram Desktop</a>，进入「设置 → 高级 → 导出 Telegram 数据」。</p></div></li>
            <li><div><b>只勾选「联系人列表」</b><p>选「机器可读 JSON」格式。导出的 <strong>result.json</strong> 也能在手机上导入。</p></div></li>
            <li><div><b>预览后选择要保存的人</b><p>自动跳过重复账号。新联系人默认停用，不导入聊天记录，也不发送消息。</p></div></li>
          </ol>
          {personal ? <>
            <input ref={file} type="file" hidden accept=".json,application/json" aria-label="Telegram 联系人文件" onChange={e => {
              const item = e.target.files?.[0]
              e.target.value = ''
              if (item) void load(item)
            }}/>
            <button className="primary wide" disabled={busy} onClick={() => file.current?.click()}><Upload/>{busy ? '正在本机读取…' : '选择 result.json'}</button>
          </> : <button className="primary wide" onClick={unlock}><LockKeyhole/>打开个人空间并导入</button>}
          <button className="tg-example" disabled={busy} onClick={() => open('示例', demo)}><FileJson/>用示例预览<ChevronRight/></button>
          <div className="tg-tip">
            {enabled ? <button className="link-btn" onClick={() => { fail(''); switchTo('scan') }}>改用手机扫码登录</button> :
              <details><summary>可以直接扫码登录吗？</summary>
                <p>{onDesktop ? '这台电脑尚未启用扫码。' : '网页无法通过 Telegram 的网页登录读取通讯录。'}
                  发行方配置过的本机桌面版支持临时扫码登录。未配置时，可直接导入上述文件，无需申请密钥。</p>
                <a href="https://github.com/rivermetstar/zhiyin-router/blob/main/docs/telegram.md" target="_blank" rel="noopener noreferrer">查看接入说明</a>
              </details>}
          </div>
        </section>}
      <InlineError message={error}/>
      <div className="row center"><button className="text-btn" onClick={() => finish()}><ArrowLeft/>返回联系人</button></div>
    </>}
  </div>
}
