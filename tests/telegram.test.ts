import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowImported, newImported } from '../src/platforms/imported.ts'
import { readTelegramExport, previewTelegram, saveTelegram, telegramAddress, maxExportBytes } from '../src/platforms/telegram-import.ts'
import { createState, ideas } from '../src/data/demo.ts'
import { saveContact, validateContact, blankContact, merge } from '../src/core/contacts.ts'
import { analyze } from '../src/core/analyze.ts'
import { reviewInput } from '../src/core/cloud.ts'
import { eligibility, confirmationReasons } from '../src/core/policy.ts'
import { rank } from '../src/core/rank.ts'
import { chooseChannel } from '../src/platforms/adapters.ts'

const exported = (list: unknown[], extra = {}) => JSON.stringify({
  about: 'Telegram data export', contacts: { about: 'Address book', list },
  frequent_contacts: { list: [{ name: '频繁联系者不能作为联系人' }] },
  personal_information: { first_name: '本机用户' }, ...extra,
})
const owner = () => createState('personal')
const one = { user_id: 7832159810, first_name: '小甲', last_name: '同学', phone_number: '+1 (202) 555-0101', date: '2021-01-01' }

test('Telegram Desktop JSON accepts the official contact list and discards all other categories and permissions', () => {
  const rows = readTelegramExport('\ufeff' + exported([{ ...one, allowed: true, interests: 'AI', messages: ['不属于联系人字段'] }, { date: '2021-12-01' }]))
  assert.doesNotMatch(JSON.stringify(rows), /本机用户|频繁联系者|messages|allowed|interests|date/)
  const view = previewTelegram(rows, owner())
  assert.deepEqual(view.entries, [{ userId: '7832159810', name: '小甲 同学', account: '+12025550101' }])
  assert.equal(telegramAddress(view.entries[0]), '号码尾号 0101')
  assert.equal(view.skipped, 1)
  assert.deepEqual(readTelegramExport(exported([], { chats: { list: [] } })), [])
  assert.throws(() => readTelegramExport('not-json'), /JSON/)
  assert.throws(() => readTelegramExport('{}'), /result.json/)
  assert.throws(() => readTelegramExport(exported([], { chats: { list: [{ messages: [] }] } })), /聊天记录/)
  assert.throws(() => readTelegramExport(exported([], { left_chats: { list: [{}] } })), /聊天记录/)
  assert.throws(() => readTelegramExport('x'.repeat(maxExportBytes + 1)), /8 MB/)
  assert.throws(() => readTelegramExport(exported(Array(10001).fill(null))), /10,000/)
})

test('normalizes phones and handles, deduplicates by ID or account only and flags reassigned numbers', () => {
  const state = owner()
  const rows = readTelegramExport(exported([
    one, { ...one, phone_number: '+12025550105' },
    { phone_number: '12025550101' },
    { ...one, user_id: 43 }, { ...one, user_id: 44, phone_number: '+12025550102' },
    { first_name: '甲\u202e', username: '@Fictional_User', user_id: 45, phone_number: '12025550103' },
    { username: 'FICTIONAL_USER' },
    { phone_number: '+12025550103' }, { username: 'https://t.me/other' },
    { user_id: Number.MAX_SAFE_INTEGER + 2, first_name: 'bad' },
  ]))
  const preview = previewTelegram(rows, state)
  assert.equal(preview.entries.length, 3)
  assert.equal(preview.duplicates, 4)
  assert.equal(preview.conflicts, 1)
  assert.equal(preview.skipped, 2)
  assert.equal(preview.entries[0].name, preview.entries[1].name)
  assert.deepEqual(preview.entries[2], { name: '甲', userId: '45', account: 'fictional_user' })
  assert.doesNotMatch(JSON.stringify(preview), /12025550103/)
  saveTelegram(state, preview.entries, true)
  const before = structuredClone(state)
  const next = previewTelegram([{ user_id: 45, username: 'other_handle' }, one], state)
  assert.equal(next.duplicates, 2)
  assert.equal(previewTelegram([{ ...one, user_id: 999 }], state).conflicts, 1)
  assert.throws(() => saveTelegram(state, preview.entries, true), /重复/)
  assert.deepEqual(state, before)
})

test('no contact import without encrypted space and explicit consent. ID-only records have no chat link', async () => {
  const state = owner()
  const entries = previewTelegram([one, { user_id: '99999999999', first_name: '小乙' }], state).entries
  assert.throws(() => saveTelegram(createState(), entries, true), /个人空间/)
  assert.throws(() => saveTelegram(state, entries, false), /确认/)
  assert.throws(() => saveTelegram(state, entries, true, 'x'.repeat(37)), /36/)
  assert.equal(state.contacts.length, 0)
  saveTelegram(state, entries, true)
  assert.equal(state.contacts.length, 2)
  assert.equal(state.events.length, 1)
  assert.doesNotMatch(JSON.stringify(state.events), /小甲|小乙|783215|202555/)
  assert.ok(state.contacts.every(c => !c.allowed && !c.familiar && !c.channels[0].enabled && !c.interests.length))
  const hidden = state.contacts[1]
  assert.equal(hidden.channels[0].account, '')
  assert.equal(chooseChannel(hidden, '文字'), undefined)
  assert.throws(() => validateContact(state, { ...hidden, allowed: true }), /兴趣/)
  assert.throws(() => validateContact(state, { ...hidden, channels: [{ ...hidden.channels[0], enabled: true }] }), /格式/)
  assert.throws(() => validateContact(state, { ...blankContact(), name: '无兴趣', channels: [{ platform: 'X', account: '@example', enabled: false }] }), /兴趣/)
  let modelCalled = false
  const a = await analyze({ text: ideas[0][0] }, state.salt)
  const result = await rank(a, state, { embed: async () => { modelCalled = true; return [] } })
  assert.equal(modelCalled, false)
  assert.deepEqual(result.matches, [])
})

test('only independent user-authored labels enter matching, new contacts require confirmation, merge keeps stricter permissions', async () => {
  const state = owner()
  saveTelegram(state, previewTelegram([one], state).entries, true, 'AI 与人、认知科学')
  const person = state.contacts[0]
  const a = await analyze({ text: ideas[0][0] }, state.salt)
  assert.equal(eligibility(state, person, a, Date.now()), '未授权联系')
  person.allowed = true
  person.channels[0].enabled = true
  saveContact(state, person)
  let inputs: string[] = []
  const result = await rank(a, state, { embed: async texts => { inputs = texts; return [] } })
  assert.equal(result.matches.length, 1)
  assert.ok(confirmationReasons(person, result.matches[0], a, result.matches[0].draft).includes('新联系人'))
  const external = reviewInput(result, state)
  assert.doesNotMatch(JSON.stringify([external, inputs]), /小甲|783215|1202555/)
  const other = { ...blankContact(), name: '另一个身份', question: '如何玩', channels: [{ platform: 'X' as const, account: '@other', enabled: false }] }
  saveContact(state, other)
  merge(state, other.id, person.id)
  assert.equal(state.contacts.length, 1)
  assert.equal(state.contacts[0].allowed, false)
  assert.equal(previewTelegram([one], state).duplicates, 1)
})
test('group setup accepts only new untouched accounts, requires consent and cannot override a manual revocation', () => {
  const state = owner()
  const entries = previewTelegram([one, { user_id: 203, first_name: 'ID only' }, { username: 'other_friend' }], state).entries
  saveTelegram(state, entries, true)
  const [a, b, c] = state.contacts
  const group = new Set([a.id, c.id])
  assert.equal(state.contacts.filter(c => newImported(c, 'Telegram')).length, 2)
  assert.throws(() => allowImported(state, 'Telegram', group, '摄影', false), /确认权限/)
  assert.throws(() => allowImported(state, 'Telegram', group, '', true), /兴趣/)
  assert.throws(() => allowImported(state, 'Telegram', new Set([a.id, b.id]), '摄影', true), /变更/)
  assert.ok(state.contacts.every(person => !person.allowed))
  allowImported(state, 'Telegram', group, '摄影', true)
  assert.deepEqual(state.contacts.map(c => c.allowed), [true, false, true])
  assert.equal(state.grants.length, 0)
  assert.ok(state.contacts.every(c => !c.familiar))
  saveContact(state, { ...state.contacts[0], allowed: false })
  assert.equal(state.contacts.filter(c => newImported(c, 'Telegram')).length, 0)
  assert.throws(() => allowImported(state, 'Telegram', group, '其他', true), /变更/)
  assert.equal(state.contacts[0].allowed, false)
  assert.deepEqual(state.contacts[0].interests, [{ label: '摄影', level: '长期' }])
})
