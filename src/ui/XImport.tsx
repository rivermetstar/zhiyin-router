import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, CircleCheck, Download, FileJson, Laptop, LockKeyhole, Upload } from 'lucide-react'
import type { State } from '../core/types.ts'
import type { Edit } from '../App.tsx'
import type { XMode, XPage, XRow } from '../../server/x.ts'
import { onDesktop } from '../platforms/desktop.ts'
import { maxXBytes, previewX, readXArchive, saveX, stageX, type XPreview } from '../platforms/x-import.ts'
import { ChannelIcon, InlineError, PageTitle } from './primitives.tsx'
import { ImportPreview } from './ImportPreview.tsx'
import { desktopStatus, XLogin, XAccessNote, type XStatus } from './XLogin.tsx'
import { readSelection, type SealedSelection } from '../data/x-file.ts'
import { TransferIn, TransferOut } from './XTransfer.tsx'
import './x.css'

type Preview = XPreview & { source: 'demo' | 'file' | 'transfer' | 'pending' | XMode; page?: Omit<XPage, 'rows'>; check: boolean }
type Props = { state: State; edit: Edit; startFile?: boolean; unlock: () => void; finish: (message?: string) => void }
const demo: XRow[] = [
  { id: '9000000000000000011', name: '小野', username: 'zy_demo_one' },
  { id: '9000000000000000012', name: '夏安', username: 'zy_demo_two' },
  { id: '9000000000000000013' },
  { id: '9000000000000000011', name: '小野', username: 'zy_demo_one' },
]
const releases = 'https://github.com/rivermetstar/zhiyin-router/releases/latest'
const external = { target: '_blank', rel: 'noopener noreferrer' }
const errorText = (e: unknown) => e instanceof Error && !(e instanceof DOMException) ? e.message : '无法读取文件，请重新选择。'

export default function XImport({ state, edit, unlock, finish, startFile }: Props) {
  const personal = state.scope === 'personal'
  const [status, ready] = useState<XStatus>()
  const [method, switchTo] = useState<'file' | XMode>()
  const [preview, show] = useState<Preview>()
  const [sealed, setSealed] = useState<SealedSelection>()
  const [removing, confirmRemove] = useState(false)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let alive = true
    void desktopStatus().then(result => { if (alive) ready(result) })
    return () => { alive = false }
  }, [])

  const open = (source: Preview['source'], rows: XRow[], page?: Preview['page'], check = false) => {
    if (source !== 'demo' && !personal) return
    try {
      const result = previewX(rows, source === 'demo' ? { ...state, contacts: [] } : state)
      show({ ...result, skipped: result.skipped + (page?.skipped || 0), source, page, check })
      fail('')
      window.scrollTo(0, 0)
    } catch (e) { fail(errorText(e)) }
  }
  async function load(item: File) {
    if (!personal || busy) return
    setBusy(true); fail('')
    try {
      if (/\.zip$/i.test(item.name)) {
        const { readXZip } = await import('../platforms/x-zip.ts')
        open('file', await readXZip(item))
        return
      }
      if (item.size > maxXBytes) throw Error('文件超过 8 MB，请只选择关注名单。')
      if (!/^(?:following(?:[-_]?part\d+)?\.js|.+\.json)$/i.test(item.name)) {
        throw Error('请先解压 X 存档，只选择 data/following.js 或只含关注账号的 JSON。')
      }
      const body = await item.text()
      if (body.trimStart().startsWith('{')) setSealed(readSelection(body))
      else open('file', readXArchive(body))
    } catch (e) { fail(errorText(e)) }
    finally { setBusy(false) }
  }
  const current = method ?? (startFile || state.xPending ? 'file' : status?.direct ? 'direct' : status?.uploadpost ? 'uploadpost' : 'file')
  const change = (method: typeof current) => { switchTo(method); fail('') }
  return <div className="tg-import x-import">
    <PageTitle title="导入联系人"/>
    {preview ? <ImportPreview platform="X" preview={preview} demo={preview.source === 'demo'} edit={edit} finish={finish}
      save={saveX} account={row => row.userId} address={row => row.handle || '待核对'}
      stage={!state.xPending ? stageX : undefined}
      transfer={preview.source !== 'transfer' ? rows =>
        <TransferOut entries={rows} key={rows.map(r => r.userId).join(',')}/> : undefined}
      detail={row => row.handle ? 'ID ' + row.userId : ''}
      back={() => { show(undefined); fail(''); window.scrollTo(0, 0) }}>
      <Source preview={preview}/>
      {preview.entries.some(row => !row.handle) && <p className="note">仅有数字 ID 的账号会保持停用。核对身份并填写名字后，才能单独启用。</p>}
    </ImportPreview> : <>
      <section className="card tg-start">
        <div className="tg-title">
          <ChannelIcon platform="X"/>
          <div><h2>从 X 导入关注</h2><small>免开发者账号 · 不读私信 · 不发消息</small></div>
        </div>
        {personal && state.xPending && !busy && !sealed && <div className="x-local"><div>
          <b>加密待导入 · {state.xPending.rows.length} 位</b>
          <p>仅保存在当前个人空间，尚未参与匹配。</p>
          <div className="x-links">
            {removing ? <>
              <button className="link-btn" onClick={() => void edit(s => { delete s.xPending }).catch(e => fail(errorText(e)))}>确认删除暂存名单</button>
              <button className="link-btn" onClick={() => confirmRemove(false)}>取消</button>
            </> : <>
              <button className="link-btn" onClick={() => open('pending', state.xPending!.rows)}>继续核对名单</button>
              <button className="link-btn" onClick={() => confirmRemove(true)}>删除暂存</button>
            </>}
          </div>
        </div></div>}
        {sealed ? <TransferIn file={sealed} back={() => setSealed(undefined)} done={rows => {
          setSealed(undefined); open('transfer', rows)
        }}/> : status ? <>
          {status.uploadpost && !busy && <div className="channel-tabs" role="group" aria-label="X 导入方式">
            {status.direct && <button aria-pressed={current === 'direct'} onClick={() => change('direct')}>直连 X</button>}
            <button aria-pressed={current === 'uploadpost'} onClick={() => change('uploadpost')}>{status.direct ? 'Upload-Post' : '登录导入'}</button>
            <button aria-pressed={current === 'file'} onClick={() => change('file')}>本地文件</button>
          </div>}
          {current !== 'file' ? <XLogin key={current} mode={current} personal={personal} unlock={unlock}
            active={setBusy} done={({ rows, ...meta }, check) => open(current, rows, meta, check)}/> : <>
            {!status.uploadpost && <div className="x-local">
              <Laptop/><div><b>想直接登录导入？</b>
                <p>用桌面版连接 Upload-Post，在预览里选择「在自己的手机上继续」，可保留名字和用户名。</p>
                <div className="x-links">
                  <a {...external} href={releases}><Download/>{onDesktop ? '更新桌面版' : '下载桌面版'}</a>
                  {!onDesktop && <a className="x-loopback" {...external} href="http://127.0.0.1:4280/#x">打开本机桌面版<ChevronRight/></a>}
                </div>
              </div>
            </div>}
            <ol className="tg-steps">
              <li><div><b>直接选择 X 存档 ZIP</b>
                <p><a href="https://x.com/settings/download_your_data" {...external}>向 X 申请存档</a>，下载后无需解压。仅提取 <strong>data/following.js</strong>，通常只有数字 ID。</p></div></li>
              <li><div><b>也可以选择单个文件</b><p>支持解压出的 <strong>following.js</strong> 或桌面版导出的加密文件 <strong>zhiyin-x.json</strong>。</p></div></li>
              <li><div><b>勾选要保留的人</b><p>仅在这台设备处理，自动跳过重复项。联系人加密保存，默认停用。</p></div></li>
            </ol>
            {personal ? <>
              <input ref={file} type="file" hidden accept=".zip,.js,.json,application/zip,application/javascript,text/javascript,application/json" aria-label="X 关注文件"
                onChange={e => { const item = e.target.files?.[0]; e.target.value = ''; if (item) void load(item) }}/>
              <button className="primary wide" disabled={busy} onClick={() => file.current?.click()}><Upload/>{busy ? '正在本机读取…' : '选择关注文件'}</button>
            </> : <button className="primary wide" onClick={unlock}><LockKeyhole/>打开个人空间并导入</button>}
          </>}
          <InlineError message={error}/>
          {!busy && <button className="tg-example" onClick={() => open('demo', demo)}><FileJson/>用示例预览<ChevronRight/></button>}
        </> : <p className="note" role="status">正在检查本机导入方式…</p>}
      </section>
      <div className="row center"><button className="text-btn" onClick={() => finish()}><ArrowLeft/>返回联系人</button></div>
    </>}
  </div>
}

function Source({ preview }: { preview: Preview }) {
  const { source, page, check } = preview
  if (source === 'pending') return <p className="note">来自本机加密待导入区。未选中的人会继续暂存。</p>
  if (source === 'file' || source === 'transfer') return <p className="note">{source === 'transfer' ? '已在本机解密' : '文件仅在本机解析'}，尚未保存联系人。</p>
  if (source === 'demo' || !page) return null
  const label = { live: '实时读取', cache: '短期缓存', snapshot: '历史快照' }[page.source]
  return <>
    <p className="note">{label}{page.asOf ? ' · ' + page.asOf : ''}
      {page.cost != null && ' · 估算额度 $' + page.cost.toFixed(2)}
      {page.pages ? ' · ' + page.pages + ' 页' + (page.stopped ? ' · 仅部分结果' : ' · 已到末页') :
        page.more && ' · 还有更多，未翻页'}。尚未保存联系人。</p>
    {page.stopped && page.stopped !== 'snapshot' && <p className="caution" role="alert">
      {{ budget: '已到套餐额度', rate: '平台限制了读取频率', safety: '已到本次读取上限', interrupted: '读取中断或平台未提供有效的下一页' }[page.stopped]}。仅显示成功返回的名单，未重试。</p>}
    {page.source === 'snapshot' && <p className="caution">这份名单可能已过期，请核对后再导入。</p>}
    {check ? <XAccessNote mode={source}/> :
      <p className="note with-icon"><CircleCheck/>本次临时授权已结束。</p>}
  </>
}
