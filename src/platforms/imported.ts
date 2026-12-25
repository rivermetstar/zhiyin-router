import { log } from '../core/actions.ts'
import { parseInterests, reviewedChannel, validateContact } from '../core/contacts.ts'
import type { Contact, State } from '../core/types.ts'

export type ImportPlatform = 'Telegram' | 'X'

// Only untouched, inactive imports with a usable address are eligible.
// An X archive ID without a handle must be reviewed individually.
export function newImported(c: Contact, platform: ImportPlatform) {
  const ch = c.channels[0]
  return !c.allowed && !c.familiar && c.channels.length === 1 && ch.platform === platform &&
    !ch.enabled && !!ch.account && (platform === 'Telegram' ?
      ch.telegram?.pending === true : ch.x?.pending === true && !!ch.x.handle && ch.x.userId === ch.account)
}

// Separate from import. Never revive someone previously disabled by hand,
// a merged identity, an unrelated channel or an automatic grant.
export function allowImported(state: State, platform: ImportPlatform, ids: Set<string>, labels: string, consent: boolean) {
  if (state.scope !== 'personal' || !consent || !ids.size) throw Error('请选择获准联系的朋友并确认权限。')
  const people = state.contacts.filter(c => ids.has(c.id) && newImported(c, platform))
  if (people.length !== ids.size || state.grants.some(g => ids.has(g.contactId))) throw Error('联系人或权限已变更，请重新选择。')
  const added = parseInterests(labels, '', '')
  const empty = { ...state, contacts: [] }
  const updated = new Map(people.map(person => {
    const channel = reviewedChannel(person.channels[0])
    const interests = [...person.interests, ...added.filter(i => !person.interests.some(t => t.label === i.label))]
    const next = validateContact(empty, {
      ...person, allowed: true, interests, channels: [{ ...channel, enabled: true }],
    })
    return [person.id, next]
  }))
  state.contacts = state.contacts.map(c => updated.get(c.id) ?? c)
  log(state, 'changed', { platform, note: people.length + ' 位开始参与匹配，发送仍需确认' })
}
