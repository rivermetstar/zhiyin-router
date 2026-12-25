import { derive } from './keys.ts'
import { maxXRows, readXArchive, type XEntry } from '../platforms/x-import.ts'

const format = 'zhiyin.x.selection.v1'
const encoder = new TextEncoder()
const additionalData = encoder.encode(format)
const invalid = '请选择知音路由导出的加密关注文件，或 X 存档中的 following.js。'
const sizeLimit = 4 * 1024 * 1024
const encode = (data: Uint8Array) => {
  // Keep the intermediate string small on mobile and align blocks to complete triplets.
  const chunks = []
  for (let i = 0; i < data.length; i += 12288) chunks.push(btoa(String.fromCharCode(...data.subarray(i, i + 12288))))
  return chunks.join('')
}
function decode(s: unknown) {
  if (typeof s !== 'string' || s.length > sizeLimit) throw Error()
  const decoded = atob(s)
  const bytes = new Uint8Array(decoded.length)
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i)
  if (encode(bytes) !== s) throw Error()
  return bytes
}

// The portable file has its own password, salt and authenticated format.
// It does not include vault keys, provider credentials, interests or permissions.
export async function makeSelection(entries: XEntry[], password: string, consent: boolean) {
  if (!consent || !entries.length || entries.length > maxXRows) throw Error('请确认只在自己的设备间转移 1–10,000 位关注对象。')
  if (password.trim().length < 12 || password.length > 128) throw Error('请为文件单独设置 12–128 位口令。')
  const rows = entries.map(({ userId, handle, name }) => ({ id: userId, username: handle?.slice(1), name }))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const { key } = await derive(password, salt)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, encoder.encode(JSON.stringify(rows)))
  const file = JSON.stringify({ format, salt: encode(salt), iv: encode(iv), ciphertext: encode(new Uint8Array(data)) })
  if (file.length > sizeLimit) throw Error('加密文件过大，请减少选中人数。')
  return file
}
export function readSelection(text: string) {
  if (text.length > sizeLimit) throw Error(invalid)
  try {
    const obj = JSON.parse(text)
    if (obj.format !== format || Object.keys(obj).length !== 4) throw Error()
    const salt = decode(obj.salt)
    const iv = decode(obj.iv)
    const ciphertext = decode(obj.ciphertext)
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 17) throw Error()
    return { salt, iv, ciphertext }
  } catch { throw Error(invalid) }
}

export type SealedSelection = ReturnType<typeof readSelection>
export async function unlockSelection({ salt, iv, ciphertext }: SealedSelection, password: string) {
  try {
    if (password.length < 12 || password.length > 128) throw Error()
    const { key } = await derive(password, salt)
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, ciphertext)
    const rows = readXArchive(new TextDecoder('utf-8', { fatal: true }).decode(data))
    if (rows.length === 0 || rows.length > maxXRows) throw Error()
    return rows
  } catch { throw Error('文件口令不对或文件已损坏，未读取联系人。') }
}
