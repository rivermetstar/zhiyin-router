import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculatePKCECodeChallenge } from 'oauth4webapi'
import { createXPort } from '../server/x-provider.ts'
import type { XMode } from '../server/x.ts'

const bridge = 'https://mcp.upload-post.com'
const endpoint = bridge + '/mcp'
const x = 'https://api.x.com/2'
const fixture = { id: '9000000000000223231', name: '虚拟好友', username: 'test_friend' }
const following = { success: true, kind: 'following', data: [fixture],
  billing: { estimated_cost_usd: 0.01 }, pagination: { has_next: true, cursor: 'private' } }
const profiles = [
  { username: 'needs_login', social_accounts: { x: { handle: 'reconnect', reauth_required: true } } },
  { username: 'unrelated', social_accounts: { youtube: { handle: 'unrelated' } } },
  { username: 'synthetic', social_accounts: { x: { handle: '@test_owner', reauth_required: false } } },
]
function client(mode: XMode, opts: { page?: unknown; error?: boolean; scope?: string; rejectRevoke?: boolean;
  text?: boolean; profiles?: unknown; status?: number } = {}) {
  const calls: string[] = []
  const hosted = mode === 'uploadpost'
  const redirect = 'http://127.0.0.1:4280/api/x/callback/' + mode
  const state = crypto.randomUUID()
  const controller = new AbortController()
  const callback = new URLSearchParams({ state, code: 'synthetic' })
  const challenge = { expected: '' }
  const access: string = crypto.randomUUID()
  const refresh: string = crypto.randomUUID()
  const network: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const headers = new Headers(init?.headers)
    assert.equal(init?.redirect, 'error')
    assert.equal(init?.credentials, 'omit')
    assert.ok(!init?.signal?.aborted)
    if (url.href === bridge + '/register') {
      calls.push('register')
      const body = JSON.parse(String(init?.body))
      assert.deepEqual(body.redirect_uris, [redirect])
      assert.equal(body.token_endpoint_auth_method, 'none')
      return Response.json({ ...body, client_id: 'sample-public-client' }, { status: 201 })
    }
    const form = new URLSearchParams(String(init?.body))
    if (url.href === (hosted ? bridge + '/token' : x + '/oauth2/token')) {
      calls.push('token')
      assert.equal(form.get('redirect_uri'), redirect)
      assert.equal(form.get('client_id'), 'sample-public-client')
      assert.equal(form.get('grant_type'), 'authorization_code')
      assert.equal(form.get('resource'), hosted ? endpoint : null)
      assert.equal(form.has('client_secret'), false)
      assert.equal(await calculatePKCECodeChallenge(form.get('code_verifier')!), challenge.expected)
      return Response.json({ access_token: access, token_type: 'bearer', expires_in: 300, scope: opts.scope,
        ...(hosted ? { refresh_token: refresh } : {}) })
    }
    if (url.href === (hosted ? bridge + '/revoke' : x + '/oauth2/revoke')) {
      calls.push(form.get('token') === access ? 'revoke-access' : 'revoke-refresh')
      assert.ok([access, refresh].includes(form.get('token')!))
      assert.equal(form.get('client_id'), 'sample-public-client')
      return new Response(null, { status: opts.rejectRevoke ? 503 : 200 })
    }
    assert.equal(headers.get('Authorization'), 'Bearer ' + access)
    if (url.href === endpoint && hosted) {
      if (init?.method === 'GET') return new Response(null, { status: 405 })
      assert.equal(init?.method, 'POST')
      const req = JSON.parse(String(init?.body))
      const rpc = (result: unknown) => Response.json({ jsonrpc: '2.0', id: req.id, result })
      if (req.method === 'initialize') {
        return rpc({ protocolVersion: req.params.protocolVersion, capabilities: { tools: {} },
          serverInfo: { name: 'synthetic', version: '1' } })
      }
      if (req.method === 'notifications/initialized') return new Response(null, { status: 202 })
      assert.equal(req.method, 'tools/call')
      calls.push(req.params.name)
      const identity = req.params.name === 'list_users'
      if (identity) assert.deepEqual(req.params.arguments, {})
      else {
        assert.equal(req.params.name, 'x_read')
        assert.deepEqual(req.params.arguments, { user: 'synthetic', action: 'following', params: { limit: 1 } })
      }
      const result = identity ? { profiles: opts.profiles ?? profiles } : opts.page ?? following
      return rpc({ isError: !identity && !!opts.error, content: [{ type: 'text', text: JSON.stringify(result) }],
        ...(opts.text ? {} : { structuredContent: { result } }) })
    }
    assert.ok(!hosted)
    if (url.href === x + '/users/me') {
      calls.push('me')
      return Response.json({ data: { id: '9000000000000123456', username: 'test_owner' } })
    }
    assert.equal(url.href, x + '/users/9000000000000123456/following?max_results=1')
    calls.push('following')
    return Response.json(opts.page ?? { data: [fixture], meta: { next_token: 'private' } }, { status: opts.status || 200 })
  }
  const port = createXPort({ mode, state, redirect, signal: controller.signal, clientId: hosted ? undefined : 'sample-public-client' }, network)
  async function authorize() {
    const url = new URL(await port.authorize())
    assert.equal(url.origin + url.pathname, hosted ? bridge + '/authorize' : 'https://x.com/i/oauth2/authorize')
    assert.equal(url.searchParams.get('redirect_uri'), redirect)
    assert.equal(url.searchParams.get('scope'), hosted ? 'mcp.full' : 'tweet.read users.read follows.read')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    challenge.expected = url.searchParams.get('code_challenge')!
    assert.ok(challenge.expected.length >= 43)
    assert.ok(!url.href.includes(access) && !url.searchParams.has('code_verifier'))
  }
  const identify = () => port.identify(callback)
  async function close() { controller.abort(); return port.close() }
  return { calls, port, authorize, identify, close }
}

test('hosted OAuth and real MCP SDK only use list_users then the specifically requested following page', async () => {
  const { port, calls, authorize, identify, close } = client('uploadpost', { scope: 'mcp.full' })
  await authorize()
  assert.deepEqual(await identify(), [{ index: 0, handle: 'test_owner' }])
  await assert.rejects(identify(), /consumed/)
  await assert.rejects(port.read(1, 1), /limit/)
  assert.deepEqual(calls, ['register', 'token', 'list_users'])
  assert.deepEqual(await port.read(0, 1), { rows: [fixture], skipped: 0, more: true, source: 'live', cost: 0.01, asOf: undefined })
  assert.equal(await close(), true)
  assert.deepEqual(calls, ['register', 'token', 'list_users', 'x_read', 'revoke-refresh', 'revoke-access'])
})

test('X user OAuth requests no write, DM or offline access, keeps 64-bit IDs intact, revokes after read', async () => {
  const { port, calls, authorize, identify, close } = client('direct', { scope: 'follows.read tweet.read users.read' })
  await authorize()
  assert.deepEqual(await identify(), [{ index: 0, handle: 'test_owner' }])
  assert.deepEqual(calls, ['token', 'me'])
  assert.deepEqual(await port.read(0, 1), { rows: [fixture], skipped: 0, more: true, source: 'live', cost: undefined, asOf: undefined })
  assert.equal(await close(), true)
  assert.deepEqual(calls, ['token', 'me', 'following', 'revoke-access'])
})

test('refuse excess scopes or stale connections and report failed revocation', async () => {
  const direct = client('direct', { scope: 'tweet.read dm.write', rejectRevoke: true })
  await direct.authorize()
  await assert.rejects(direct.identify(), /scope/)
  assert.equal(await direct.close(), false)
  assert.deepEqual(direct.calls, ['token', 'revoke-access'])
  const hosted = client('uploadpost', { profiles: profiles.slice(0, 2) })
  await hosted.authorize()
  await assert.rejects(hosted.identify(), /reconnect/)
  assert.equal(await hosted.close(), true)
  assert.ok(!hosted.calls.includes('x_read'))
})

test('cached and dated snapshots remain distinguishable and never include unrelated response fields', async () => {
  for (const snapshot of [true, false]) {
    const c = client('uploadpost', { text: true, page: { ...following, cached: true, from_snapshot: snapshot,
      as_of: '2026-02-04T12:15:00Z', includes: ['do-not-keep'], data: [{ ...fixture, bio: 'do-not-keep' }] } })
    await c.authorize()
    await c.identify()
    const result = await c.port.read(0, 1)
    assert.equal(result.source, snapshot ? 'snapshot' : 'cache')
    assert.equal(result.asOf, '2026-02-04T12:15:00Z')
    assert.doesNotMatch(JSON.stringify(result), /do-not-keep|private/)
    await c.close()
  }
})

test('invalid, oversized or rate-limited replies stop after exactly one following call', async () => {
  for (const [page, error] of [
    [{ data: [fixture, fixture] }, /over-limit/], [{ error_code: 'x_reconnect_required' }, /reconnect/],
    [{ success: false, error: 'x_read_payment_required' }, /budget/], [{ quota_exceeded: true }, /budget/],
    [{ error_code: 'x_daily_read_budget_reached' }, /budget/], [{ kind: 'mentions', data: [fixture] }, /upstream/],
    [{ message: 'unsupported' }, /upstream/],
  ] as const) {
    const c = client('uploadpost', { page })
    await c.authorize()
    await c.identify()
    await assert.rejects(c.port.read(0, 1), error)
    assert.equal(c.calls.filter(v => v === 'x_read').length, 1)
    await c.close()
  }
  const direct = client('direct', { status: 429 })
  await direct.authorize()
  await direct.identify()
  await assert.rejects(direct.port.read(0, 1), /rate/)
  assert.equal(direct.calls.filter(v => v === 'following').length, 1)
  await direct.close()
})
