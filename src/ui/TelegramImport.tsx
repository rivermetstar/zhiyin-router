import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, CircleCheck, FileJson, LockKeyhole, ShieldCheck, Upload } from 'lucide-react'
import type { State } from '../core/types.ts'
import type { Edit } from '../App.tsx'
import {
  maxExportBytes, previewTelegram, readTelegramExport, saveTelegram,
  type TelegramPreview, type TelegramRow,
} from '../platforms/telegram-import.ts'
import { ChannelIcon, InlineError, PageTitle } from './primitives.tsx'
import { desktopEnabled, devicesNote, onDesktop, TelegramLogin } from './TelegramLogin.tsx'
import { TelegramChoices } from './TelegramChoices.tsx'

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
    {preview ? <PreviewList preview={preview} edit={edit} finish={finish} back={() => { show(undefined); fail(''); window.scrollTo(0, 0) }}/> : <>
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

function PreviewList({ preview, edit, finish, back }: {
  preview: Preview; edit: Edit; finish: Props['finish']; back: () => void
}) {
  const { entries, source, skipped, duplicates, conflicts } = preview
  const demo = source === '示例'
  const [selected, select] = useState(() => new Set(entries))
  const [error, fail] = useState('')
  const [busy, saving] = useState(false)
  const [consent, agree] = useState(false)
  const [labels, setLabels] = useState('')
  const change = (next: typeof selected) => { select(next); agree(false) }
  const commit = async () => {
    if (busy || demo || !consent || !selected.size) return
    saving(true)
    try {
      await edit(s => saveTelegram(s, [...selected], consent, labels))
      finish('已加密保存 ' + selected.size + ' 位，默认停用')
    } catch (e) { fail(errorText(e)); saving(false) }
  }

  return <section className="card tg-preview">
    <div className="tg-title">
      <ChannelIcon platform="Telegram"/>
      <div><h2>{demo ? '示例预览' : '核对 Telegram 联系人'}</h2>
        <small>可导入 {entries.length} 位 · 重复 {duplicates} 位{skipped > 0 && ' · 无有效资料 ' + skipped + ' 位'}{conflicts > 0 && ' · 账号冲突 ' + conflicts + ' 位'}</small>
      </div>
    </div>
    {preview.checkDevices ? <p role="alert" className="caution">未能确认退出。{devicesNote}</p> :
      source === '扫码' && <p className="note with-icon"><CircleCheck/>已退出本次 Telegram 登录，尚未保存联系人。</p>}
    {demo && <p className="note">以下均为虚拟联系人。可以试选，不会写入通讯录。</p>}
    {conflicts > 0 && <p className="note">部分账号对应的用户 ID 不同，已保留原资料并跳过冲突项。</p>}
    {entries.length > 0 ? <>
      <TelegramChoices items={entries} selected={selected} account={row => row.account} change={change} disabled={busy}/>
      {!demo && <>
        <label>所选朋友的共同兴趣（选填）<input maxLength={150} value={labels} disabled={busy} onChange={e => { setLabels(e.target.value); agree(false) }} placeholder="如徒步、旅行，留空可稍后填写"/></label>
        <label className="check"><input type="checkbox" checked={consent} disabled={busy} onChange={e => agree(e.target.checked)}/>
          我已获准在本机保存所选联系人。导入后保持停用。</label>
        <InlineError message={error}/>
        <button className="primary wide" disabled={!consent || !selected.size || busy} onClick={commit}>
          <ShieldCheck/>{busy ? '正在加密…' : '确认导入 ' + selected.size + ' 位'}
        </button>
      </>}
    </> : <p className="note">没有可新增的联系人。已有资料和权限保持不变。</p>}
    <button className={(demo ? 'primary' : 'secondary') + ' wide'} disabled={busy} onClick={back}>
      {demo ? '结束示例，返回导入' : '放弃预览并返回'}
    </button>
  </section>
}
