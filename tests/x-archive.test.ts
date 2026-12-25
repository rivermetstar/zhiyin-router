import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ZipWriter, BlobWriter, TextReader } from '@zip.js/zip.js/index-native.js'
import { createState } from '../src/data/demo.ts'
import { readXZip } from '../src/platforms/x-zip.ts'
import { previewX, saveX, stageX } from '../src/platforms/x-import.ts'
import { makeSelection, readSelection, unlockSelection } from '../src/data/x-file.ts'
import { collectFollowing } from '../server/x-provider.ts'

const people = [{ id: '9000000000000223231', name: '虚拟同学', username: 'test_friend' },
  { id: '9000000000000223232', name: '虚拟港湾', username: 'test_bay' }]
const assignment = (part = 0) => 'window.YTD.following.part' + part + ' = ' +
  JSON.stringify([{ following: { accountId: people[part].id, userLink: 'https://example.invalid' } }])
async function archive(files: Record<string, string>, level = 6) {
  const zip = new ZipWriter(new BlobWriter(), { useWebWorkers: false, level })
  for (const [file, text] of Object.entries(files)) await zip.add(file, new TextReader(text))
  return await zip.close()
}
test('ZIP reads only exact following entries from the archive and understands split exports', async () => {
  const files = {
    'twitter-archive/data/following.js': assignment(),
    'twitter-archive/data/following-part1.js': assignment(1),
    'twitter-archive/data/direct-messages.js': 'not even valid JS',
    'twitter-archive/data/followers.js': assignment(),
    'twitter-archive/other/data/following.js': 'untrusted',
    'twitter-archive/data/following.js.txt': 'untrusted',
    'index.html': 'not relevant',
  }
  for (const level of [0, 6]) assert.deepEqual(await readXZip(await archive(files, level)),
    people.map(({ id }) => ({ id })))
  assert.deepEqual(await readXZip(await archive({ 'data/following.js': assignment() })), [{ id: people[0].id }])
})

test('ZIP fails closed on scripts, duplicates, gaps, non-following data and excessive file size', async () => {
  await assert.rejects(readXZip(new Blob(['bad'])), /压缩包/)
  for (const files of [
    { 'data/direct-messages.js': assignment() },
    { '../data/following.js': assignment() },
    { 'data/following.js': assignment() + ';throw Error()' },
    { 'data/following.js': JSON.stringify([{ dmConversation: {} }]) },
    { 'data/following.js': assignment(), 'export/data/following.js': assignment(1) },
    { 'data/following-part1.js': assignment(1) },
    { 'data/following.js': ' '.repeat(8 * 1024 * 1024) + '[]' },
  ] as Record<string, string>[]) await assert.rejects(readXZip(await archive(files)), /压缩包|不完整|过大/)
})

test('encrypted staging is separate from contacts, requires authorization and retains unreviewed entries', () => {
  const s = createState('personal')
  const entries = previewX(people, s).entries
  assert.throws(() => stageX(createState(), entries, true), /个人空间/)
  assert.throws(() => stageX(s, entries, false), /确认/)
  stageX(s, entries, true)
  assert.equal(s.contacts.length, 0)
  assert.equal(s.events.length, 0)
  assert.deepEqual(s.xPending?.rows, people)
  assert.throws(() => stageX(s, entries, true), /已有/)
  saveX(s, entries.slice(0, 1), true)
  assert.deepEqual(s.xPending?.rows, people.slice(1))
  assert.equal(s.contacts[0].allowed, false)
  saveX(s, entries.slice(1), true)
  assert.equal(s.xPending, undefined)
  assert.ok(s.contacts.every(c => !c.allowed && !c.channels[0].enabled))
})

test('portable selection contains no identity in plaintext and cannot be unlocked with the wrong passphrase', async () => {
  const pass = 'synthetic-only-pass'
  const state = createState('personal')
  const items = previewX(people, state).entries
  await assert.rejects(makeSelection(items, pass, false), /确认/)
  await assert.rejects(makeSelection(items, 'short', true), /口令/)
  await assert.rejects(makeSelection([], pass, true), /确认/)
  const sealed = await makeSelection(items, pass, true)
  assert.doesNotMatch(sealed, /900000000000022|虚拟|test_friend|synthetic-only/)
  assert.notEqual(sealed, await makeSelection(items, pass, true))
  const data = readSelection(sealed)
  await assert.rejects(unlockSelection(data, pass + 'x'), /口令/)
  assert.deepEqual(await unlockSelection(data, pass), people)
  data.ciphertext[0] ^= 1
  await assert.rejects(unlockSelection(data, pass), /损坏/)
  for (const bad of [sealed.slice(0, -2), JSON.stringify({ ...JSON.parse(sealed), salt: 'x' }),
    JSON.stringify({ ...JSON.parse(sealed), tracking: true })]) assert.throws(() => readSelection(bad))
})

const api = (i: number, next?: string) => ({
  kind: 'following', success: true, data: [people[i]], billing: { estimated_cost_usd: 0.01 },
  pagination: { has_next: !!next, next_cursor: next },
})
test('authorized full following read is sequential, bounded, counts progress, and does not expose cursors', async () => {
  const steps: unknown[] = []
  const result = await collectFollowing(async cursor => {
    steps.push(cursor)
    return cursor ? { ...api(1), cached: true } : api(0, 'next-page')
  }, new AbortController().signal, count => steps.push(count))
  assert.deepEqual(steps, [undefined, 1, 'next-page', 2])
  assert.deepEqual(result, { rows: people, skipped: 0, cost: 0.02, source: 'cache', more: false, pages: 2 })
  let calls = 0
  const bounded = await collectFollowing(async () => api(0, String(++calls)), new AbortController().signal)
  assert.equal(calls, 100)
  assert.equal(bounded.stopped, 'safety')
})
test('full read stops at quota, snapshot, rate limit or bad cursor and never retries', async () => {
  const signal = new AbortController().signal
  await assert.rejects(collectFollowing(async () => ({ error_code: 'x_daily_read_budget' }), signal), /budget/)
  for (const [result, reason] of [
    [{ error_code: 'x_read_payment_required' }, 'budget'],
    [{ quota_exceeded: true }, 'budget'],
    [{ error: 'rate_limit' }, 'rate'],
    [{ success: false }, 'interrupted'],
    [{ ...api(1), pagination: { has_next: true } }, 'interrupted'],
    [api(1, 'repeat'), 'interrupted'],
    [{ ...api(1, 'next'), from_snapshot: true }, 'snapshot'],
  ] as const) {
    let calls = 0
    const page = await collectFollowing(async cursor => {
      calls++
      return cursor ? result : api(0, 'repeat')
    }, signal)
    assert.equal(calls, 2)
    assert.equal(page.stopped, reason)
    assert.equal(page.more, true)
    assert.equal(page.rows[0].id, people[0].id)
  }
  const controller = new AbortController()
  await assert.rejects(collectFollowing(async () => {
    controller.abort()
    return api(0)
  }, controller.signal), { name: 'AbortError' })
})
test('a large list can move once between devices without dropping ID-only rows or switching on matching', async () => {
  const state = createState('personal')
  const rows = Array.from({ length: 10_000 }, (_, i) => ({
    id: '90' + String(1000000000 + i),
    ...(i % 3 ? { name: '虚拟'.repeat(15), username: 'test_' + i } : {}),
  }))
  const entries = previewX(rows, state).entries
  assert.equal(entries.length, 10000)
  const pass = 'synthetic-only-bulk'
  const file = await makeSelection(entries, pass, true)
  assert.ok(file.length < 4 * 1024 * 1024)
  assert.doesNotMatch(file, /虚拟|test_420/)
  const list = previewX(await unlockSelection(readSelection(file), pass), state)
  assert.deepEqual(list.entries, entries)
  stageX(state, list.entries, true)
  assert.equal(state.xPending?.rows.length, 10000)
  assert.equal(state.contacts.length, 0)
  assert.throws(() => previewX([...rows, people[0]], state), /10,000/)
})
