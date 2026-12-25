import { parsePhoneNumberFromString } from 'libphonenumber-js/min'

type ContactPicker = {
  select(properties: ['tel'], options: { multiple: false }): Promise<{ tel?: unknown[] }[]>
}

export function deviceContacts(): ContactPicker | undefined {
  const picker = (navigator as Navigator & { contacts?: ContactPicker }).contacts
  if (window.isSecureContext && window.top === window && typeof picker?.select === 'function') return picker
}

function numbers(values: unknown[]) {
  // Do not infer the country from the browser locale, IP or SIM. Skip extensions,
  // service codes and mixed text instead of joining digits into a new account.
  const phones = new Set<string>()
  for (const raw of values) {
    if (typeof raw !== 'string' || raw.length > 80) continue
    const compact = raw.normalize('NFKC').trim().replace(/^tel:/i, '')
      .replace(/[\s().\u200e\u200f\u2010\u2011\u2012\u2013-]/g, '').replace(/^00/, '+')
    if (/^\+?\d{5,15}$/.test(compact)) phones.add(compact)
  }
  if (!phones.size) throw Error('没有可用的电话号码，请改为手动填写国际号码。')
  if (phones.size > 12) throw Error('这张名片的号码太多，请直接填写要用的号码。')
  return [...phones]
}

export function fullNumber(number: string, code: string) {
  const international = number.startsWith('+')
  const prefix = code.trim().replace(/^\+/, '')
  if (!international && !/^[1-9]\d{0,2}$/.test(prefix)) return
  const raw = international ? number : '+' + prefix + number
  if (!/^\+[1-9]\d{6,14}$/.test(raw)) return
  const parsed = parsePhoneNumberFromString(raw)
  if (!parsed?.isPossible() || (international ? parsed.number !== number : parsed.countryCallingCode !== prefix)) return
  return parsed.number
}

export async function selectNumber(picker: ContactPicker): Promise<string[]> {
  const selected = await picker.select(['tel'], { multiple: false })
  if (!selected?.length) throw new DOMException('已取消', 'AbortError')
  if (selected.length !== 1) throw Error('请只选择一位联系人。')
  return numbers(Array.isArray(selected[0]?.tel) ? selected[0].tel : [])
}

export async function readCard(file: File): Promise<string[]> {
  if (!/\.vcf$/i.test(file.name) || !file.size || file.size > 1024 * 1024) throw Error('请选择一张不超过 1 MB 的 .vcf 名片。')
  const text = (await file.text()).trim()
  if (!/^BEGIN:VCARD\r?\n/i.test(text) || !/\nEND:VCARD$/i.test(text) ||
      text.match(/^(?:BEGIN|END):/gim)?.length !== 2) throw Error('请选择一张个人名片，不能使用整本通讯录。')
  const { default: ICAL } = await import('ical.js')
  let rows: unknown[]
  try {
    const card = ICAL.parse(text)
    if (card?.[0] !== 'vcard' || !Array.isArray(card[1])) throw Error()
    rows = card[1]
  } catch { throw Error('无法读取名片，请直接填写国际号码。') }
  // Names, addresses, photos, notes and URLs never enter the application state.
  return numbers(rows.flatMap(r => Array.isArray(r) && r[0] === 'tel' ? [r[3]] : []))
}
