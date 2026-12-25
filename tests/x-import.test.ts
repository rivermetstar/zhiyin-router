import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createState, ideas } from '../src/data/demo.ts'
import { blankContact, merge, saveContact, validateContact } from '../src/core/contacts.ts'
import { analyze } from '../src/core/analyze.ts'
import { reviewInput } from '../src/core/cloud.ts'
import { rank } from '../src/core/rank.ts'
import { confirmationReasons, eligibility, decide } from '../src/core/policy.ts'
import { chooseChannel, prepareHandoff } from '../src/platforms/adapters.ts'
import { newImported, allowImported } from '../src/platforms/imported.ts'
import { saveTelegram } from '../src/platforms/telegram-import.ts'
import { previewX, readXArchive, saveX, maxXBytes } from '../src/platforms/x-import.ts'
import type { XRow } from '../server/x.ts'

const owner = () => createState('personal')
const one = { id: '9000000000000223231', name: '虚拟同学', username: 'test_friend' }
const two = { id: '9000000000000223232', name: '虚拟同学', username: 'test_other' }
const archive = 'window.YTD.following.part0 = ' + JSON.stringify([one, two].map(row => ({
  following: { accountId: row.id, userLink: 'https://example.invalid/ignore-me' },
})))

test('read only the X archive following assignment, never execute a script, resolve a URL or convert snowflakes to numbers', () => {
  const state = owner()
  const rows = readXArchive('\ufeff ' + archive + ';\n')
  assert.deepEqual(rows, [{ id: one.id }, { id: two.id }])
  const entries = previewX(rows, state).entries
  assert.equal(entries.length, 2)
  saveX(state, entries, true)
  assert.ok(state.contacts.every(c => !c.allowed && !newImported(c, 'X') && !chooseChannel(c, '文字')))
  assert.doesNotMatch(JSON.stringify(state), /example.invalid/)
  assert.throws(() => allowImported(state, 'X', new Set([state.contacts[0].id]), 'AI', true), /变更/)
  const person = state.contacts[0]
  assert.throws(() => validateContact(state, { ...person, allowed: true, question: '如何思考',
    channels: [{ ...person.channels[0], enabled: true }] }), /核对身份/)
  for (const bad of [archive + ';globalThis.tracked = true', archive.replace('following.', 'direct_messages.'),
    'window.YTD.following.part0 = alert(1)', 'PK ZIP', '[{"dmConversation":{}}]',
    '[{"id":"123","messages":["private"]}]', '[{"following":{"accountId":"123","messages":[]}}]', 'not json']) {
    assert.throws(() => readXArchive(bad), /following.js/)
  }
  assert.throws(() => readXArchive('a'.repeat(maxXBytes + 1)), /8 MB/)
  assert.throws(() => readXArchive(JSON.stringify(Array(10001).fill(one))), /10,000/)
})

test('X identifier and handle conflicts are quarantined. No guessing from similar names or lossy inputs', () => {
  const state = owner()
  const rows: XRow[] = readXArchive(JSON.stringify([one, { ...one, username: 'Test_Friend' },
    { ...two, name: '\n\u202e虚拟同学' }, { id: 9000000000000000312 }, { id: '0' },
    { id: '123', username: '../unsafe' }, { id: '456', username: 'login' }]))
  const p = previewX(rows, state)
  assert.equal(p.duplicates, 1)
  assert.equal(p.skipped, 4)
  assert.equal(p.entries.length, 2)
  assert.equal(p.entries[1].name, one.name)
  const ambiguous = previewX([one, { ...two, username: one.username }], state)
  assert.equal(ambiguous.conflicts, 2)
  assert.equal(ambiguous.entries.length, 0)
  assert.equal(previewX([one, { ...two, id: one.id }], state).conflicts, 2)
  assert.deepEqual(previewX([{ id: one.id }, one], state).entries, [p.entries[0]])
  saveX(state, p.entries, true)
  const before = structuredClone(state)
  assert.equal(previewX([one], state).duplicates, 1)
  assert.equal(previewX([{ ...one, username: two.username }], state).conflicts, 1)
  assert.equal(previewX([{ ...one, id: '123' }], state).conflicts, 1)
  assert.throws(() => saveX(state, p.entries, true), /重复/)
  assert.throws(() => saveContact(state, { ...blankContact(), name: 'other', question: 'test',
    channels: [{ platform: 'X', account: '@TEST_FRIEND', enabled: false }] }), /已属于/)
  assert.deepEqual(state, before)
  const other = owner()
  saveContact(other, { ...blankContact(), name: 'other', question: 'test',
    channels: [{ platform: 'X', account: '@TEST_FRIEND', enabled: false }] })
  assert.equal(previewX([one], other).duplicates, 1)
})

test('X import is encrypted-space only, atomic, permissionless by default and cannot activate mismatched channels', () => {
  const state = owner()
  const entries = previewX([one, two], state).entries
  assert.throws(() => saveX(createState(), entries, true), /个人空间/)
  assert.throws(() => saveX(state, entries, false), /确认/)
  assert.throws(() => saveX(state, entries, true, '兴'.repeat(37)), /36/)
  assert.equal(state.contacts.length, 0)
  saveX(state, entries, true)
  assert.doesNotMatch(JSON.stringify(state.events), /虚拟|test_friend|900000000/)
  assert.ok(state.contacts.every(c => !c.allowed && !c.interests.length && !c.familiar &&
    c.preferred === 'X' && !c.channels[0].enabled && newImported(c, 'X')))
  const ids = new Set(state.contacts.map(c => c.id))
  saveTelegram(state, [{ name: 'other', userId: '123', account: 'tg_sample' }], true)
  assert.throws(() => allowImported(state, 'Telegram', ids, '摄影', true), /变更/)
  assert.throws(() => allowImported(state, 'X', ids, '摄影', false), /确认/)
  assert.throws(() => allowImported(state, 'X', ids, '', true), /兴趣/)
  allowImported(state, 'X', ids, '摄影', true)
  assert.ok(!state.contacts[2].allowed && state.contacts[0].allowed)
  assert.ok(state.contacts.every(c => !c.familiar && !newImported(c, 'X')))
  saveContact(state, { ...state.contacts[0], allowed: false })
  assert.throws(() => allowImported(state, 'X', ids, '摄影', true), /变更/)
  merge(state, state.contacts[0].id, state.contacts[2].id)
  assert.equal(state.contacts.length, 2)
  assert.equal(state.contacts[0].allowed, false)
  assert.equal(state.contacts[0].channels.length, 2)
  assert.equal(previewX([one], state).duplicates, 1)
})

test('X identity stays out of model requests, new recipient needs extra confirmation, handoff URL contains only ID', async () => {
  const state = owner()
  saveX(state, previewX([one], state).entries, true, 'AI 与人、认知科学')
  const analysis = await analyze({ text: ideas[0][0] }, state.salt)
  assert.equal(eligibility(state, state.contacts[0], analysis, Date.now()), '未授权联系')
  allowImported(state, 'X', new Set([state.contacts[0].id]), '', true)
  const person = state.contacts[0]
  let inputs: string[] = []
  const result = await rank(analysis, state, { embed: async t => { inputs = t; return [] } })
  assert.equal(result.matches.length, 1)
  const match = result.matches[0]
  assert.equal(match.platform, 'X')
  assert.ok(confirmationReasons(person, match, analysis, match.draft).includes('新联系人'))
  assert.doesNotMatch(JSON.stringify([reviewInput(result, state), inputs]), /虚拟|test_friend|900000000/)
  assert.equal(decide(state, analysis, match, match.draft, 'X', Date.now(), 'confirmed').kind, 'blocked')
  assert.equal(decide(state, analysis, match, match.draft, 'X', Date.now(), 'reviewed').kind, 'allowed')
  const link = prepareHandoff('personal', person.channels[0], match.draft, false, true)
  assert.equal(link.url, 'https://x.com/messages/compose?recipient_id=' + one.id)
  assert.equal(link.prefilled, false)
  state.paused = true
  assert.equal(decide(state, analysis, match, match.draft, 'X', Date.now(), 'reviewed').kind, 'blocked')
})
