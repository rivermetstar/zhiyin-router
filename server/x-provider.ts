import * as oauth from 'oauth4webapi'
import { registerClient } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { XPort, XSettings, XIdentity, XRow, XPage } from './x.ts'

const bridge = 'https://mcp.upload-post.com'
const endpoint = bridge + '/mcp'
const x = 'https://api.x.com/2'
const modes = {
  uploadpost: {
    issuer: bridge,
    authorization_endpoint: bridge + '/authorize',
    token_endpoint: bridge + '/token',
    revocation_endpoint: bridge + '/revoke',
    registration_endpoint: bridge + '/register',
    scope: 'mcp.full',
  },
  direct: {
    issuer: 'https://x.com',
    authorization_endpoint: 'https://x.com/i/oauth2/authorize',
    token_endpoint: x + '/oauth2/token',
    revocation_endpoint: x + '/oauth2/revoke',
    scope: 'tweet.read users.read follows.read',
  },
}
const validId = (id: unknown): id is string => typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id)
const validHandle = (handle: unknown): handle is string => typeof handle === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(handle)
const object = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}

function reason(data: unknown) {
  // Do not surface upstream messages, URLs, credentials or profile contents.
  const text = JSON.stringify(data)?.slice(0, 12000) ?? ''
  if (text.includes('x_reconnect_required')) return Error('reconnect')
  if (/x_read_payment_required|x_daily_read_budget|quota_exceeded|CreditsDepleted|insufficient_credits/.test(text)) return Error('budget')
  if (/rate_limit|too many requests/i.test(text)) return Error('rate')
  return Error('upstream')
}

function pageFrom(value: unknown, limit: number): XPage {
  const page = object(value)
  if (page.success === false || page.error || page.error_code || page.quota_exceeded) throw reason(page)
  if (page.kind && page.kind !== 'following') throw Error('upstream')
  if (!Array.isArray(page.data) && object(page.meta).result_count !== 0) throw reason(page)
  const data = Array.isArray(page.data) ? page.data : []
  if (data.length > limit) throw Error('over-limit')
  const rows: XRow[] = []
  for (const raw of data) {
    const { id, username, name } = object(raw)
    if (!validId(id)) continue
    rows.push({ id, username: validHandle(username) ? username : undefined,
      name: typeof name === 'string' ? name.slice(0, 128) : undefined })
  }
  const estimate = object(page.billing).estimated_cost_usd
  const cost = typeof estimate === 'number' && Number.isFinite(estimate) && estimate >= 0 ? estimate : undefined
  return {
    rows, skipped: data.length - rows.length, cost,
    more: !!(object(page.pagination).has_next || object(page.meta).next_token),
    source: page.from_snapshot || page.served_from === 'snapshot' || page.live_limit_reason ? 'snapshot' : page.cached ? 'cache' : 'live',
    asOf: typeof page.as_of === 'string' && /^[0-9T:Z.+-]{10,35}$/.test(page.as_of) ? page.as_of : undefined,
  }
}

export function createXPort(settings: XSettings, network: typeof fetch = fetch): XPort {
  const { mode, redirect, state, signal } = settings
  const as = modes[mode]
  const hosted = mode === 'uploadpost'
  const client = { client_id: settings.clientId ?? '' }
  const verifier = oauth.generateRandomCodeVerifier()
  let session: oauth.TokenEndpointResponse | undefined
  let mcp: Client | undefined
  let exchange: Promise<void> | undefined
  const profiles: { handle: string; key: string }[] = []

  const request: typeof fetch = (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const allowed = [as.token_endpoint, as.revocation_endpoint, ...(hosted ? [endpoint, bridge + '/register'] : [])]
    const profile = !hosted && url.origin === 'https://api.x.com' &&
      /^\/2\/users\/(me|[1-9]\d{0,19}\/following)$/.test(url.pathname)
    if (!allowed.includes(url.href) && !profile) throw Error('host')
    const signals = [AbortSignal.timeout(15000)]
    if (url.href !== as.revocation_endpoint) signals.push(signal)
    if (init.signal) signals.push(init.signal)
    return network(input, { ...init, signal: AbortSignal.any(signals), credentials: 'omit', redirect: 'error', cache: 'no-store' })
  }
  const authOptions = { [oauth.customFetch]: request }
  const directRead = async (path: string) => {
    if (!session) throw Error('auth')
    const response = await request(x + path, { headers: { authorization: 'Bearer ' + session.access_token } })
    if (response.status === 402) throw Error('budget')
    if (response.status === 429) throw Error('rate')
    if (!response.ok) throw Error('upstream')
    return object(await response.json())
  }
  async function tool(input: { action: 'following'; user: string; params: { limit: number; cursor?: string } } | undefined) {
    if (!mcp) throw Error('auth')
    const result = await mcp.callTool(input ? { name: 'x_read', arguments: input } :
      { name: 'list_users', arguments: {} }, undefined, { timeout: 17000, signal })
    if (result.isError) throw reason(result.content)
    const data = object(result.structuredContent)
    if (data.result) return object(data.result)
    if (data.profiles || data.data) return data
    const text = Array.isArray(result.content) && result.content.find(v => v.type === 'text')?.text
    if (typeof text !== 'string') throw Error('upstream')
    const fallback = object(JSON.parse(text))
    return object(fallback.result ?? fallback)
  }
  async function redeem(parameters: URLSearchParams) {
    const params = oauth.validateAuthResponse(as, client, parameters, state)
    const response = await oauth.authorizationCodeGrantRequest(as, client, oauth.None(), params, redirect, verifier,
      { ...authOptions, additionalParameters: hosted ? { resource: endpoint } : undefined })
    session = await oauth.processAuthorizationCodeResponse(as, client, response)
    const expected = new Set(as.scope.split(' '))
    if (session.scope && session.scope.split(/\s+/).some(s => !expected.has(s))) throw Error('scope')
  }
  return {
    async authorize() {
      if (hosted) {
        const registration = await registerClient(new URL(bridge), {
          clientMetadata: {
            client_name: 'Zhiyin Router', redirect_uris: [redirect], grant_types: ['authorization_code'],
            response_types: ['code'], token_endpoint_auth_method: 'none', scope: as.scope,
          },
          fetchFn: request,
        })
        if (!/^[\w.-]{5,150}$/.test(registration.client_id)) throw Error('registration')
        client.client_id = registration.client_id
      }
      if (!client.client_id) throw Error('unconfigured')
      const url = new URL(as.authorization_endpoint)
      url.search = new URLSearchParams({
        response_type: 'code', client_id: client.client_id, redirect_uri: redirect, state, scope: as.scope,
        code_challenge_method: 'S256', code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
        ...(hosted ? { resource: endpoint } : {}),
      }).toString()
      return url.href
    },
    async identify(parameters) {
      if (exchange) throw Error('consumed')
      exchange = redeem(parameters)
      await exchange
      signal.throwIfAborted()
      if (hosted) {
        mcp = new Client({ name: 'zhiyin-router', version: '0.3.0' })
        const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
          requestInit: { headers: { authorization: 'Bearer ' + session!.access_token } },
          fetch: request, reconnectionOptions: { initialReconnectionDelay: 1000, maxReconnectionDelay: 1000,
            reconnectionDelayGrowFactor: 1, maxRetries: 0 },
        })
        await mcp.connect(transport, { signal, timeout: 17000 })
        const info = await tool(undefined)
        if (!Array.isArray(info.profiles)) throw reason(info)
        for (const raw of info.profiles) {
          const profile = object(raw)
          const channel = object(object(profile.social_accounts).x)
          const handle = typeof channel.handle === 'string' ? channel.handle.replace(/^@/, '') : ''
          if (profile.blocked || channel.reauth_required || typeof profile.username !== 'string' ||
              !profile.username || profile.username.length > 200 || !validHandle(handle)) continue
          profiles.push({ handle, key: profile.username })
        }
      } else {
        const me = object((await directRead('/users/me')).data)
        if (validId(me.id) && validHandle(me.username)) profiles.push({ handle: me.username, key: me.id })
      }
      if (!profiles.length) throw Error('reconnect')
      return profiles.map(({ handle }, index): XIdentity => ({ index, handle }))
    },
    async read(index, limit, progress) {
      const profile = profiles[index]
      if (!profile) throw Error('limit')
      if (limit === 'all') {
        if (!hosted) throw Error('limit')
        return collectFollowing(cursor => tool({ action: 'following', user: profile.key,
          params: { limit: 100, ...(cursor ? { cursor } : {}) } }), signal, progress)
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error('limit')
      const response = hosted ?
        await tool({ action: 'following', user: profile.key, params: { limit } }) :
        await directRead('/users/' + profile.key + '/following?max_results=' + limit)
      return pageFrom(response, limit)
    },
    async close() {
      await exchange?.catch(() => {})
      const last = session
      session = undefined
      profiles.length = 0
      const closing = mcp?.close().catch(() => {}) ?? Promise.resolve()
      mcp = undefined
      const tokens = [last?.refresh_token, last?.access_token].filter((t): t is string => !!t)
      const revoked = await Promise.allSettled(tokens.map(async token => {
        const response = await oauth.revocationRequest(as, client, oauth.None(), token, {
          ...authOptions, additionalParameters: { token_type_hint: token === last?.access_token ? 'access_token' : 'refresh_token' },
        })
        await oauth.processRevocationResponse(response)
      }))
      await closing
      return revoked.every(r => r.status === 'fulfilled')
    },
  }
}

// Only an explicitly authorized hosted read may follow cursors. No retries,
// no automatic upgrades and no second page after any limit or stale snapshot.
export async function collectFollowing(get: (cursor?: string) => Promise<Record<string, unknown>>,
  signal: AbortSignal, progress?: (count: number) => void): Promise<XPage> {
  const result: XPage = { source: 'live', rows: [], skipped: 0, more: true, pages: 0 }
  const deadline = Date.now() + 90_000
  const seen = new Set<string>()
  let cursor: string | undefined
  while (result.more) {
    signal.throwIfAborted()
    if (Date.now() > deadline || seen.size >= 100) { result.stopped = 'safety'; break }
    try {
      const value = await get(cursor)
      signal.throwIfAborted()
      const page = pageFrom(value, 100)
      if (page.source !== 'live') result.source = page.source
      if (page.asOf) result.asOf = page.asOf
      if (page.cost != null) result.cost = Math.round(((result.cost || 0) + page.cost) * 10000) / 10000
      result.pages!++
      result.skipped += page.skipped
      result.rows.push(...page.rows)
      progress?.(result.rows.length)
      const pagination = object(value.pagination)
      const next = pagination.next_cursor ?? object(value.meta).next_token
      result.more = page.more || !!next
      if (page.source === 'snapshot') { result.stopped = 'snapshot'; result.more = true; break }
      if (!result.more && pagination.has_next !== false && page.rows.length + page.skipped === 100) {
        result.stopped = 'interrupted'; result.more = true
        break
      }
      if (!result.more) break
      if (!page.rows.length || typeof next !== 'string' || next.length > 4096 || !next || seen.has(next)) {
        result.stopped = 'interrupted'
        break
      }
      cursor = next
      seen.add(next)
    } catch (e) {
      if (!result.rows.length || signal.aborted) throw e
      const reason = e instanceof Error ? e.message : ''
      result.stopped = reason === 'budget' || reason === 'rate' ? reason : 'interrupted'
      break
    }
  }
  return result
}
