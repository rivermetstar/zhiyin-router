import { useState } from 'react'
import { ChevronDown, Share } from 'lucide-react'
import { canShareOnDevice } from '../platforms/device.ts'

export function DeviceShare({ text, file, disabled, open }: {
  text: string; file?: File; disabled: boolean; open: () => void
}) {
  const [checked, check] = useState(false)
  if (!canShareOnDevice(text, file)) return null
  return <details className="channel-help device-share" onToggle={e => { if (!e.currentTarget.open) check(false) }}>
    <summary><span><Share/>{file ? '通过系统分享原文件' : '用手机系统分享'}</span><ChevronDown/></summary>
    {file && <p className="note">原文件「{file.name}」约 {(file.size / 1024 / 1024).toFixed(2)} MB，可能含位置或拍摄信息。</p>}
    <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={e => check(e.target.checked)}/>
      我同意把{file ? '原文件和草稿' : '草稿'}交给系统，并会重新选择应用和聊天对象。
    </label>
    <p className="note">请核对收件人，避免选到公开发布。部分应用只接收文件或文字。</p>
    <button className="secondary wide" disabled={!checked || disabled} onClick={() => { check(false); open() }}>
      <Share/>{file ? '分享原文件和草稿' : '打开系统分享'}
    </button>
  </details>
}
