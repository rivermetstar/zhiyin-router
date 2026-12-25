import { useState } from 'react'
import { useDraftCopy } from './useDraftCopy.ts'
import { ArrowUpRight, Check, ChevronDown, ClipboardCopy, LockKeyhole, ShieldCheck } from 'lucide-react'
import { type QuickPlatform, quickAction } from '../platforms/quick.ts'
import { adapters, prefillIssue } from '../platforms/adapters.ts'
import type { Channel } from '../core/types.ts'
import { ChannelIcon, InlineError, PageTitle } from './primitives.tsx'
import { DeviceShare } from './DeviceShare.tsx'
import { deviceShare } from '../platforms/device.ts'
import { PhonePicker } from './PhonePicker.tsx'

const sample = '知音路由草稿测试，看到这句话就可以关闭聊天。'
const options: QuickPlatform[] = ['Telegram', 'X', 'WhatsApp']

export function PlatformCheck({ paused, shareText, attachment, save, showImport, phone }: {
  phone: () => void
  paused: boolean; shareText: string; attachment?: File; save: (channel?: Channel) => void; showImport: (platform: 'Telegram' | 'X') => void
}) {
  const [platform, set] = useState<QuickPlatform>('Telegram')
  const [accounts, setAccounts] = useState({ Telegram: '', X: '', WhatsApp: '' })
  const [draft, setDraft] = useState(sample)
  const [include, setInclude] = useState(true)
  const [verified, verify] = useState(false)
  const [opened, mark] = useState(false)
  const [outcome, confirm] = useState('')
  const [deviceStatus, setDeviceStatus] = useState('')
  const [picking, setPicking] = useState(false)
  const tg = platform === 'Telegram'
  const issue = prefillIssue(platform, draft)
  const prefillable = platform !== 'X'
  const account = accounts[platform]
  const normalized = adapters[platform].normalize(account.trim())
  const action = quickAction(platform, account, draft, include)
  const disabled = paused || !draft.trim() || (!!action.warnings.length && !verified)
  const { box, waiting, ready, copy, note } = useDraftCopy(draft, JSON.stringify([platform, account, include]), disabled)
  const reset = () => { verify(false); mark(false); confirm(''); setDeviceStatus('') }
  const setTarget = (value: string) => {
    reset()
    setPicking(false)
    setAccounts({ ...accounts, [platform]: value })
  }
  const open = async () => {
    if (disabled || waiting || !action.url) return
    if (!action.prefilled && !ready && !await copy(true)) return
    window.open(action.url, '_blank', 'noopener,noreferrer')
    mark(true)
    confirm('')
  }
  return <div className="platform-check">
    <PageTitle title="试连平台"/>
    <section className="card">
      <div className="channel-tabs" role="group" aria-label="试连平台">
        {options.map(p => <button key={p} aria-label={p} aria-pressed={p === platform} onClick={() => { reset(); set(p) }}>
          <ChannelIcon platform={p} decorative/>{p}
        </button>)}
      </div>
      <p className="note with-icon"><ShieldCheck/>用已登录的 {platform} 试一下。无需开发者账号，最后由你在聊天里点发送。</p>
      <div className="row between"><label htmlFor="trial-draft">试用草稿</label>
        {shareText.trim() && draft !== shareText && <button className="link-btn" disabled={paused} onClick={() => { reset(); setDraft(shareText); setInclude(false) }}>带入分享页文字</button>}
      </div>
      <textarea ref={box} className="draft" id="trial-draft" value={draft} maxLength={3000} onChange={e => { reset(); setDraft(e.target.value) }}/>
      <div className="row between target-row">
        <label htmlFor="trial-target">{tg ? '指定聊天' : prefillable ? '国际手机号码' : '指定会话或主页'}<span className="optional">选填</span></label>
        {prefillable && <button className="link-btn" disabled={paused || waiting} onClick={() => setPicking(true)}>选号码</button>}
      </div>
      {picking && prefillable && !paused && <PhonePicker close={() => setPicking(false)} useNumber={setTarget}/>}
      <input id="trial-target" type={platform === 'WhatsApp' ? 'tel' : 'text'} autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={200}
        placeholder={adapters[platform].hint} value={account} onChange={e => setTarget(e.target.value)}/>
      {action.error ? <InlineError message={action.error}/> : <p className="note">{action.detail}</p>}
      {action.warnings.length > 0 && <label className="check caution">
        <input type="checkbox" checked={verified} onChange={e => verify(e.target.checked)}/>
        含{action.warnings.join('、')}，链接不含正文。我已核对内容并同意复制到剪贴板。
      </label>}
      {prefillable && !action.warnings.length && !issue && <label className="check">
        <input type="checkbox" checked={include} onChange={e => { reset(); setInclude(e.target.checked) }}/>
        允许把草稿放进 {platform} 链接，网址可能留在浏览记录中
      </label>}
      {issue && <p className="note">{issue}</p>}
      {prefillable && include && !action.warnings.length && !issue && draft.trim() && !action.prefilled &&
        <p className="note">文字较长，将复制全文，请在客户端粘贴。</p>}
      <div className="check-operations">
        <button className="secondary" disabled={disabled || waiting} onClick={() => copy()} aria-label="仅复制草稿"><ClipboardCopy/>复制</button>
        <button className="primary" onClick={open} disabled={disabled || waiting || !action.url}>
          {paused ? '已暂停' : waiting ? '正在复制' : ready ? action.label.replace(/^复制并/, '') : action.label}<ArrowUpRight/>
        </button>
      </div>
      {note && <small className="copy-result" role="status">{note}</small>}
      {prefillable && <DeviceShare key={draft + platform} file={attachment} text={draft} disabled={disabled || waiting || !!action.error} open={async () => {
        try {
          await deviceShare(draft, attachment)
          setDeviceStatus('已请求系统分享，发送结果请在应用内确认。')
        } catch (e) { setDeviceStatus(e instanceof Error && e.name === 'AbortError' ? '已取消，草稿已保留。' : '未能打开系统分享，请用上面的复制按钮。') }
      }}/>}
      {deviceStatus && <p className="note" role="status">{deviceStatus}</p>}
      {opened && <div className="confirm-platform">
        <h3>刚才打开到哪一步？</h3>
        <p className="note">网页看不到聊天结果。你的选择只用于本页排查。</p>
        <div className="picks">
          {(prefillable ? ['已看到草稿', '只有会话', '没有打开'] : ['已进入指定会话', '仅主页或收件箱', '没有打开']).map(value =>
            <button key={value} aria-pressed={outcome === value} onClick={() => confirm(value)}>{outcome === value && <Check/>}{value}</button>)}
        </div>
        {outcome && <p role="status" className="note">{
          outcome === '没有打开' ? '先允许打开新窗口，确认客户端已安装并登录。也可以点上面的「复制」，手动切到应用。' :
            outcome === '只有会话' ? '点「复制」后在聊天中粘贴。只读频道、旧客户端或已有草稿时可能无法预填。' :
              outcome === '仅主页或收件箱' ? 'X 可能只允许从主页进入私信。也可以在网页版进入目标会话，复制地址栏网址，填到上面再试。' :
                '已由你确认跳转正常。要参与日常匹配，请把朋友的账号添加到加密联系人里。'
        }</p>}
      </div>}
      {platform !== 'WhatsApp' && <button className="secondary wide" onClick={() => showImport(platform)}>
        <ChannelIcon platform={platform} decorative/><span>{tg ? '从 Telegram 批量导入联系人' : '从 X 批量导入关注'}</span>
      </button>}
      <details className="channel-help">
        <summary>{tg ? '朋友没有 Telegram 用户名怎么办？' : prefillable ? 'WhatsApp 需要商业账号吗？' : '怎样直接打开 X 一对一会话？'}<ChevronDown/></summary>
        <p className="note">{tg ? '留空就可以在 Telegram 里选人。也可以使用对方同意提供的国际号码，如 +1 开头的号码。可否找到取决于对方的隐私设置。' :
          prefillable ? '不需要。只使用 WhatsApp 官方的点击聊天链接。号码请带国家或地区码，也可以粘贴对方的 wa.me 号码链接。' :
          '在已登录的 X 网页版打开目标会话，复制地址栏中含 /i/chat/ 或 /messages/ 和两段数字的网址。手机上也可以填 @用户名，打开主页后点信封。知音路由不会生成公开帖子。'}</p>
      </details>
    </section>
    <p className="caption">这里只试用真实平台，不使用虚拟联系人，也不保存输入。</p>
    <button className="secondary wide" onClick={phone}>接收 iPhone 多闪提醒<ArrowUpRight/></button>
    <button className="link-btn protect" onClick={() => save(normalized ? { platform, account: normalized, enabled: true } : undefined)}>
      <LockKeyhole/>{normalized ? '把这个账号加入我的联系人' : '管理我的加密联系人'}
    </button>
  </div>
}
