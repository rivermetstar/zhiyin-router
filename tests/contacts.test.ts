import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fullNumber, readCard, selectNumber } from '../src/platforms/contactNumber.ts'
import { adapters, prepareHandoff } from '../src/platforms/adapters.ts'
import { quickAction } from '../src/platforms/quick.ts'

const vcard = (text: string, version = '3.0') =>
  'BEGIN:VCARD\r\nVERSION:' + version + '\r\nFN:测试名片\r\n' + text + '\r\nEND:VCARD\r\n'
const file = (text: string, name = 'contact.vcf') => new File([text], name, { type: 'text/vcard' })

test('contact picker requests one tel field only. Empty or unexpected multi-select is never accepted', async () => {
  const values = await selectNumber({ select: async (properties, options) => {
    assert.deepEqual(properties, ['tel'])
    assert.deepEqual(options, { multiple: false })
    return [{ tel: ['+1 (202) 555-0111', 'tel:+12025550111', '00 1 202 555 0112', '202.555.0113', 123, '#321'] }]
  } })
  assert.deepEqual(values, ['+12025550111', '+12025550112', '2025550113'])
  await assert.rejects(selectNumber({ select: async () => [] }), { name: 'AbortError' })
  await assert.rejects(selectNumber({ select: async () => [{},{}] }), /只选择一位/)
  await assert.rejects(selectNumber({ select: async () => [{ tel: ['*123#','tel:+12025550111;ext=17'] }] }), /没有可用/)
})

test('vCard 3 and 4 extract only phone fields, ignore unrelated data, and reject bundles', async () => {
  const input = vcard('item1.TEL;TYPE=CELL:+1 202 555 0141\r\nURL:https://example.invalid/\r\nNOTE:private +12025550143\r\nTEL:+1202\r\n 5550142')
  assert.deepEqual(await readCard(file(input)), ['+12025550141', '+12025550142'])
  assert.deepEqual(await readCard(file(vcard('TEL;VALUE=uri:tel:+1-202-555-0112', '4.0'))), ['+12025550112'])
  await assert.rejects(readCard(file(input + input)), /整本通讯录/)
  await assert.rejects(readCard(file(vcard('NOTE:12025550111'))), /没有可用/)
  await assert.rejects(readCard(file(vcard('TEL:+12025550120'), 'list.json')), /vcf/)
  await assert.rejects(readCard(file(' '.repeat(1024 * 1024 + 1))), /1 MB/)
})

test('local phone numbers need an explicit country code. Never infer one from device locale', () => {
  assert.equal(fullNumber('2025550111', ''), undefined)
  assert.equal(fullNumber('2025550111', '+1'), '+12025550111')
  assert.equal(fullNumber('2025550111', '1'), '+12025550111')
  assert.equal(fullNumber('2025550111', '20x'), undefined)
  assert.equal(fullNumber('+12025550112', '86'), '+12025550112')
  assert.equal(adapters.WhatsApp.normalize('13800000000'), undefined)
  assert.equal(adapters.WhatsApp.normalize('0012025550111'), '+12025550111')
  assert.equal(adapters.WhatsApp.normalize('wa.me/12025550111'), '+12025550111')
})

test('a leading mention never becomes an inline Telegram request. Broken characters fail closed', () => {
  for (const draft of ['@name 你好', ' \uFFFC@bot 晚安', '\u200B@name 早', '\uD83D']) {
    assert.equal(quickAction('Telegram', '', draft, true).url, 'https://web.telegram.org/')
    assert.equal(quickAction('Telegram', '@friend', draft, true).url, 'https://t.me/friend')
  }
  assert.equal(prepareHandoff('personal', { platform:'Telegram', account:'friend', enabled:true }, '@name 你好', false, true).prefilled, false)
  assert.equal(quickAction('Telegram','','发给 @朋友',true).prefilled, true)
  assert.equal(quickAction('WhatsApp','+12025550111','@name 你好',true).prefilled, true)
})
test('WhatsApp routes emoji via clipboard without changing ordinary Chinese, numeric, or URL payloads', () => {
  const channel = { platform: 'WhatsApp', account: '+12025550111', enabled: true } as const
  for (const emoji of ['😊', '☕', '☺', '❤️', '✈️', '👩🏿‍💻', '🇨🇳', '1️⃣', '🎯']) {
    const draft = '分享' + emoji + '今晚'
    const quick = quickAction('WhatsApp', '', draft, true)
    assert.equal(quick.prefilled, false)
    assert.equal(quick.url, 'https://web.whatsapp.com/')
    assert.equal(quickAction('WhatsApp', channel.account, draft, true).url, 'https://wa.me/12025550111')
    assert.equal(prepareHandoff('personal', channel, draft, false, true).url, 'https://wa.me/12025550111')
    assert.equal(quickAction('Telegram', '', draft, true).prefilled, true)
  }
  for (const draft of ['北𠮷祥','早安！和你分享这个。\n#好天气 A+B & C = D / E 100%', 'https://example.test/1?a=x&b=2']) {
    const msg = quickAction('WhatsApp', '', draft, true)
    assert.equal(msg.prefilled, true)
    assert.equal(new URL(msg.url!).searchParams.get('text'), draft)
  }
})
