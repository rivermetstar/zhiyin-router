import { test, expect, type Page } from '@playwright/test'
import { once } from 'node:events'
import { buffer } from 'node:stream/consumers'
import { createServer, get } from 'node:http'
import { localApi } from '../server/local.ts'
import { makeXService } from '../server/x.ts'
import { ideas } from '../src/data/demo.ts'

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const sample = { id: '9000000000000223231', name: '虚拟同学', username: 'test_friend' }
const base = 'http://127.0.0.1:4286'
const password = 'testing-local-only'
const archive = 'window.YTD.following.part0 = ' + JSON.stringify([
  { following: { accountId: sample.id, userLink: 'https://example.invalid/do-not-follow' } },
  { following: { accountId: sample.id } },
])
const file = (text = archive, name = 'following.js') => ({ name, mimeType: 'text/javascript', buffer: Buffer.from(text) })
async function createVault(page: Page) {
  await page.getByLabel('创建本机口令').fill(password)
  await page.getByLabel('重复口令').fill(password)
  await page.locator('dialog input[type=checkbox]').check()
  await press(page, '创建加密空间').click()
  await expect(page.locator('dialog')).toHaveCount(0)
}
async function fit(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}
async function localData(page: Page) {
  return page.evaluate(async () => new Promise<string>(resolve => {
    const db = indexedDB.open('zhiyin-local-v1')
    db.onsuccess = () => {
      const row = db.result.transaction('spaces').objectStore('spaces').get('personal')
      row.onsuccess = () => resolve(JSON.stringify(row.result))
    }
  }))
}

test('X trial and sample preview are reachable without a vault and never contact other domains', async ({ page }) => {
  const unexpected: string[] = []
  page.on('request', r => {
    if (!r.url().startsWith(base) || r.method() !== 'GET' || /\/api\/review|onnx$/.test(r.url())) unexpected.push(r.url())
  })
  await page.goto('/#connect')
  await page.locator('.channel-tabs button').nth(1).click()
  await page.getByText('从 X 批量导入关注', { exact: true }).click()
  await expect(page).toHaveURL(/#x$/)
  await expect(page.getByText('从 X 导入关注', { exact: true })).toBeVisible()
  await expect(page.getByLabel('X 关注文件')).toHaveCount(0)
  await fit(page)
  await press(page, '用示例预览').click()
  await expect(page.locator('.tg-preview')).toContainText('可导入 3 位 · 重复 1 位')
  await expect(page.locator('.tg-preview')).toContainText('均为虚拟联系人')
  await page.getByLabel('筛选导入联系人').fill('zy_demo_one')
  await expect(page.locator('.tg-people label')).toHaveCount(1)
  await press(page, '取消选中搜索结果').click()
  await expect(page.locator('.tg-count')).toContainText('已选 2 位')
  await fit(page)
  await press(page, '结束示例，返回导入').click()
  await press(page, '返回联系人').click()
  await press(page, '导入').click()
  await page.getByText('从 X 批量导入', { exact: true }).click()
  await expect(page).toHaveURL(/#x$/)
  expect(unexpected).toEqual([])
})

test('X file path refuses scripts and DMs, stores encrypted ID-only entries without group activation or network lookups', async ({ page }) => {
  const unexpected: string[] = []
  page.on('request', r => {
    if (!r.url().startsWith(base) || r.method() !== 'GET' || /9000000000|\/api\/review/.test(r.url())) unexpected.push(r.url())
  })
  await page.goto('/#x')
  await press(page, '打开个人空间并导入').click()
  await createVault(page)
  const input = page.getByLabel('X 关注文件')
  await input.setInputFiles(file('window.YTD.direct_messages.part0 = []', 'direct-messages.js'))
  await expect(page.getByRole('alert')).toContainText('只选择')
  await input.setInputFiles(file(archive + ';document.title="changed"'))
  await expect(page.getByRole('alert')).toContainText('请选择 X 存档')
  await expect(page).not.toHaveTitle('changed')
  await input.setInputFiles(file())
  await expect(page.locator('.tg-preview')).toContainText('可导入 1 位 · 重复 1 位')
  await expect(page.locator('.tg-preview')).toContainText(sample.id)
  await expect(page.locator('.tg-preview')).toContainText('仅有数字 ID')
  await expect(press(page, '确认导入 1 位')).toBeDisabled()
  await fit(page)
  await press(page, '放弃预览并返回').click()
  await input.setInputFiles(file())
  await page.getByLabel(/我已获准在本机保存/).check()
  await press(page, '确认导入 1 位').click()
  await expect(page.locator('.profile-line')).toHaveCount(1)
  await expect(page.locator('.profile-line')).toContainText('已停用')
  await expect(page.locator('.tg-fresh')).toHaveCount(0)
  await fit(page)
  const data = await localData(page)
  expect(data).toContain('ciphertext')
  expect(data).not.toContain(sample.id)
  await press(page, '导入').click()
  await page.getByText('从 X 批量导入', { exact: true }).click()
  await input.setInputFiles(file())
  await expect(page.locator('.tg-preview')).toContainText('没有可新增的联系人')
  await press(page, '放弃预览并返回').click()
  await press(page, '返回联系人').click()
  await page.locator('.profile-line').click()
  await expect(page.getByRole('link', { name: '在 X 核对身份' })).toHaveAttribute('href', 'https://x.com/intent/user?user_id=' + sample.id)
  await page.getByLabel('允许使用X', { exact: true }).check()
  await page.getByLabel('长期兴趣').fill('AI 与人')
  await page.getByLabel('我已获准联系此人，允许参与匹配').check()
  await press(page, '保存联系人').click()
  await expect(page.locator('dialog')).toContainText('请先核对身份并填写名字')
  expect(unexpected).toEqual([])
})

// Browser pop-up, callback, cookies and coordinator are real. Intercept the
// provider's navigation BEFORE opening a pop-up. No account or internet required.
async function installPort(page: Page, options: { direct?: boolean; snapshot?: boolean; revoke?: boolean } = {}) {
  const calls: string[] = []
  const unexpected: string[] = []
  const broker = makeXService({ enabled: true, clientId: options.direct ? 'test-client-id' : '',
    factory: async settings => ({
      async authorize() {
        calls.push('start-' + settings.mode)
        const address = new URL(settings.mode === 'uploadpost' ? 'https://mcp.upload-post.com/authorize' : 'https://x.com/i/oauth2/authorize')
        address.search = new URLSearchParams({ state: settings.state, redirect_uri: settings.redirect,
          code_challenge_method: 'S256', code_challenge: 'fixture' }).toString()
        return address.href
      },
      async identify() { calls.push('account'); return [{ index: 0, handle: 'fictional' }, { index: 1, handle: 'tester' }] },
      async read(index, limit) {
        calls.push('following:' + index + ',' + limit)
        return { rows: [sample], source: options.snapshot ? 'snapshot' : 'live', cost: 0.01, more: true, skipped: 0 }
      },
      async close() { calls.push('close'); return options.revoke !== false },
    }),
  })
  // Use real WebKit cookie handling on a real HTTP origin. Fulfilled route
  // headers alone do not round-trip HttpOnly cookies on every browser.
  const local = localApi(broker)
  const server = createServer((req, res) => {
    const path = req.url || '/'
    if (path.startsWith('/api/x/')) {
      void local(req, res, () => { res.writeHead(404).end() })
      return
    }
    if (req.method !== 'GET' || path.startsWith('/api/') || path.includes(sample.id)) {
      unexpected.push(path)
      res.writeHead(403).end()
      return
    }
    get(base + path, file => {
      res.writeHead(file.statusCode!, file.headers)
      file.pipe(res)
    }).on('error', () => res.destroy())
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port
  page.once('close', () => { server.close(); server.closeAllConnections(); void broker.stop() })
  await page.context().route(url => url.origin !== origin, async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (['https://mcp.upload-post.com/authorize', 'https://x.com/i/oauth2/authorize'].includes(url.origin + url.pathname)) {
      const link = url.searchParams.get('redirect_uri') + '?state=' + url.searchParams.get('state')
      return route.fulfill({ contentType: 'text/html', body: '<a href="' + link + '&code=approved">Approve</a>' +
        '<a href="' + link + '&error=access_denied">Deny</a>' })
    }
    unexpected.push(url.origin)
    await route.abort()
  })
  async function begin() {
    await page.goto(origin + '/#x')
    await press(page, '打开个人空间并连接').click()
    await createVault(page)
  }
  async function popup() {
    const button = press(page, options.direct ? '直接登录 X' : '登录 Upload-Post')
    await expect(button).toBeDisabled()
    await page.getByLabel(options.direct ? /我同意临时登录/ : /我了解权限范围/).check()
    const next = page.context().waitForEvent('page')
    await button.click()
    const p = await next
    await expect(p.getByText('Approve')).toBeVisible()
    expect(await p.evaluate(() => window.opener === null)).toBe(true)
    return p
  }
  return { calls, unexpected, begin, popup, broker }
}
test('hosted X login verifies the account before one read, disconnects, previews, then requires separate contact consent', async ({ page }) => {
  const x = await installPort(page)
  await x.begin()
  await expect(page.locator('.x-permission')).toContainText('含发布权限')
  await fit(page)
  expect(x.calls).toEqual([])
  const auth = await x.popup()
  await auth.getByText('Approve').click()
  await expect(auth.locator('body')).toContainText('尚未读取关注名单')
  await expect(page.locator('.x-account')).toContainText('已核对 X 账号')
  expect(x.calls).toEqual(['start-uploadpost', 'account'])
  const read = press(page, '读取并预览 1 位')
  await expect(read).toBeDisabled()
  await expect(page.locator('.x-pending')).toContainText('$0.01')
  await page.getByLabel('同意使用额度').check()
  await page.getByLabel('本次最多读取几位').selectOption('3')
  await expect(press(page, '读取并预览 3 位')).toBeDisabled()
  await expect(page.locator('.x-pending')).toContainText('$0.03')
  await page.getByLabel('本次最多读取几位').selectOption('1')
  await page.getByLabel('同意使用额度').check()
  await page.getByLabel('要读取的 X 账号').selectOption('1')
  await expect(read).toBeDisabled()
  await page.getByLabel('同意使用额度').check()
  await fit(page)
  await read.click()
  await expect(page.locator('.tg-preview')).toContainText('实时读取 · 估算额度 $0.01 · 还有更多，未翻页')
  await expect(page.locator('.tg-preview')).toContainText('本次临时授权已结束')
  await expect(page.locator('.tg-preview')).toContainText('@test_friend')
  await fit(page)
  expect(x.calls).toEqual(['start-uploadpost', 'account', 'following:1,1', 'close'])
  await expect(press(page, '确认导入 1 位')).toBeDisabled()
  await page.getByLabel(/我已获准在本机保存/).check()
  await press(page, '确认导入 1 位').click()
  await expect(page.locator('.profile-line')).toContainText('已停用')
  await page.getByLabel('搜索联系人').fill('test_friend')
  await expect(page.locator('.profile-line')).toHaveCount(1)
  await page.locator('.tg-fresh').click()
  await page.locator('.tg-people input').first().check()
  await page.getByLabel('补充共同兴趣').fill('认知科学、AI 与人')
  await expect(press(page, '启用 1 位参与匹配')).toBeDisabled()
  await page.getByLabel(/我已核对所选账号并获准通过 X/).check()
  await press(page, '启用 1 位参与匹配').click()
  await expect(page.locator('dialog')).toHaveCount(0)
  const data = await localData(page)
  expect(data).toContain('ciphertext')
  expect(data).not.toMatch(/虚拟同学|test_friend|9000000000|fictional/)
  await page.locator('nav').getByText('分享').click()
  await page.getByLabel('想分享的内容').fill(ideas[0][0])
  await press(page, '匹配知音').click()
  await press(page, '查看草稿').click()
  await expect(page.locator('dialog')).toContainText('@test_friend · ' + sample.id)
  await expect(press(page, '复制并打开 X 私信')).toBeDisabled()
  await page.getByLabel(/我已核对收件人和内容/).check()
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (draft: string) => { document.body.dataset.clip = draft },
    } })
    window.open = () => ({ location: { replace: (value: string) => { document.body.dataset.stub = value } }, close: () => {} }) as unknown as Window
  })
  await press(page, '复制草稿').click()
  await expect(page.locator('body')).toHaveAttribute('data-clip', /虚拟同学/)
  await press(page, '打开 X 私信').click()
  await expect(page.locator('body')).toHaveAttribute('data-stub', 'https://x.com/messages/compose?recipient_id=' + sample.id)
  await press(page, '没发，重试').click()
  await expect(page.locator('dialog')).toContainText('确认草稿')
  expect(x.unexpected).toEqual([])
  await x.broker.stop()
})

test('X denial, cancellation and navigating away close the login without accessing the list', async ({ page }) => {
  const x = await installPort(page)
  await x.begin()
  const denied = await x.popup()
  await denied.getByText('Deny').click()
  await expect(page.getByRole('alert')).toContainText('你取消了授权')
  expect(x.calls).toEqual(['start-uploadpost', 'close'])
  await x.popup()
  await press(page, '取消并断开').click()
  await expect(press(page, '登录 Upload-Post')).toBeDisabled()
  const next = await x.popup()
  await next.getByText('Approve').click()
  await expect(page.locator('.x-account')).toContainText('已核对 X 账号')
  await press(page, '返回联系人').click()
  await expect.poll(() => x.calls).toEqual(['start-uploadpost', 'close', 'start-uploadpost', 'close', 'start-uploadpost', 'account', 'close'])
  await expect(page.locator('.profile-line')).toHaveCount(0)
  expect(x.unexpected).toEqual([])
  await x.broker.stop()
})

test('an operator-configured direct connection returns only a preview, with warnings on a failed revocation', async ({ page }) => {
  const x = await installPort(page, { direct: true, revoke: false })
  await x.begin()
  await expect(press(page, '直连 X')).toHaveAttribute('aria-pressed', 'true')
  await fit(page)
  const auth = await x.popup()
  await auth.getByText('Approve').click()
  await expect(page.locator('.x-account')).toContainText('尚未读取关注名单')
  await page.getByLabel('同意使用额度').check()
  await press(page, '读取并预览 1 位').click()
  await expect(page.getByRole('alert')).toContainText('未能确认撤销')
  await expect(page.getByRole('link', { name: /X 已连接的应用/ })).toHaveAttribute('href', 'https://x.com/settings/connected_apps')
  await press(page, '放弃预览并返回').click()
  await press(page, '返回联系人').click()
  await expect(page.locator('.profile-line')).toHaveCount(0)
  expect(x.calls).toEqual(['start-direct', 'account', 'following:0,1', 'close'])
  expect(x.unexpected).toEqual([])
  await x.broker.stop()
})

test('blocked pop-up has a safe fallback link. Snapshots require review and cannot auto-save', async ({ page }) => {
  const x = await installPort(page, { snapshot: true })
  await x.begin()
  await page.evaluate(() => { window.open = () => null })
  await page.getByLabel(/我了解权限范围/).check()
  await press(page, '登录 Upload-Post').click()
  const link = page.getByRole('link', { name: '打开授权页' })
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  const opened = page.context().waitForEvent('page')
  await link.click()
  const p = await opened
  await p.getByText('Approve').click()
  await page.getByLabel('同意使用额度').check()
  await press(page, '读取并预览 1 位').click()
  await expect(page.locator('.tg-preview')).toContainText('历史快照')
  await expect(page.locator('.tg-preview')).toContainText('可能已过期')
  await expect(press(page, '确认导入 1 位')).toBeDisabled()
  expect(x.unexpected).toEqual([])
  await x.broker.stop()
})
test('real ZIP selection goes to encrypted pending storage, supports partial import and explicit deletion after unlock', async ({ page }) => {
  const { ZipWriter, BlobWriter, TextReader } = await import('@zip.js/zip.js/index-native.js')
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false })
  await writer.add('twitter-example/data/following.js', new TextReader(archive))
  await writer.add('twitter-example/data/following-part1.js', new TextReader(archive.replaceAll(sample.id, '9000000000000223232').replace('part0', 'part1')))
  await writer.add('twitter-example/data/direct-messages.js', new TextReader('document.title = "unexpected"'))
  const blob = await writer.close()
  const sent: string[] = []
  page.on('request', r => {
    if (!r.url().startsWith(base) || r.method() !== 'GET' || /9000000000|\/api\/review|\.zip$/.test(r.url())) sent.push(r.url())
  })
  await page.goto('/#x-file')
  await press(page, '打开个人空间并导入').click()
  await createVault(page)
  const input = page.getByLabel('X 关注文件')
  await input.setInputFiles({ name: 'sample.zip', mimeType: 'application/zip', buffer: Buffer.from(await blob.arrayBuffer()) })
  await expect(page.locator('.tg-preview')).toContainText('可导入 2 位 · 重复 2 位')
  await expect(page).not.toHaveTitle('unexpected')
  const stage = press(page, '加密暂存名单，稍后导入')
  await expect(stage).toBeDisabled()
  await page.getByLabel(/我已获准在本机保存/).check()
  await stage.click()
  await expect(page.locator('.tg-fresh')).toContainText('加密待导入 · 2 位')
  await expect(page.locator('.profile-line')).toHaveCount(0)
  expect(await localData(page)).not.toContain('9000000000')
  await page.goto('/#x-file')
  await page.reload()
  await expect(page.locator('body')).not.toContainText(sample.id)
  await press(page, '打开个人空间并导入').click()
  await page.getByLabel('本机口令', { exact: true }).fill(password)
  await press(page, '解锁').click()
  await press(page, '继续核对名单').click()
  await page.locator('.tg-people input').first().uncheck()
  await page.getByLabel(/我已获准在本机保存/).check()
  await press(page, '确认导入 1 位').click()
  await expect(page.locator('.tg-fresh')).toContainText('加密待导入 · 1 位')
  await expect(page.locator('.profile-line')).toContainText('已停用')
  await page.locator('.tg-fresh').click()
  await press(page, '删除暂存').click()
  await press(page, '确认删除暂存名单').click()
  await expect(press(page, '继续核对名单')).toHaveCount(0)
  await press(page, '返回联系人').click()
  await expect(page.locator('.profile-line')).toHaveCount(1)
  await expect(page.locator('.tg-fresh')).toHaveCount(0)
  expect(sent).toEqual([])
})

test('portable file is opt-in, rejects incorrect password and imports only a disabled selection', async ({ page }) => {
  const pass = 'synthetic-only-transfer'
  await page.goto('/#x-file')
  await press(page, '打开个人空间并导入').click()
  await createVault(page)
  const input = page.getByLabel('X 关注文件')
  await input.setInputFiles(file(JSON.stringify([sample]), 'my-list.json'))
  await page.getByText('在自己的手机上继续', { exact: true }).click()
  await page.getByLabel('新建文件口令').fill(pass)
  await page.getByLabel('重复文件口令').fill(pass)
  const button = press(page, '下载 1 位的加密文件')
  await expect(button).toBeDisabled()
  await page.getByLabel(/我获准在自己的设备间/).check()
  const downloaded = page.waitForEvent('download')
  await button.click()
  const output = await downloaded
  expect(output.suggestedFilename()).toBe('zhiyin-x.json')
  const content = await buffer(await output.createReadStream())
  expect(content.toString()).not.toContain(sample.id)
  expect(content.toString()).not.toContain(sample.name)
  await press(page, '放弃预览并返回').click()
  await input.setInputFiles({ name: 'zhiyin-x.json', mimeType: 'application/json', buffer: content })
  await page.getByLabel('加密文件口令').fill(pass + 'x')
  await press(page, '在本机解密并预览').click()
  await expect(page.getByRole('alert')).toContainText('口令不对')
  await page.getByLabel('加密文件口令').fill(pass)
  await press(page, '在本机解密并预览').click()
  await expect(page.locator('.tg-preview')).toContainText('@test_friend')
  await expect(press(page, '确认导入 1 位')).toBeDisabled()
  await page.getByLabel(/我已获准在本机保存/).check()
  await press(page, '确认导入 1 位').click()
  await expect(page.locator('.profile-line')).toContainText('已停用')
})

test('all following requires renewed opt-in even when one read is already checked', async ({ page }) => {
  const x = await installPort(page)
  await x.begin()
  const auth = await x.popup()
  await auth.getByText('Approve').click()
  await page.getByLabel('同意使用额度').check()
  await page.getByLabel('本次最多读取几位').selectOption('全部关注')
  const read = press(page, '读取并预览全部关注')
  await expect(read).toBeDisabled()
  await expect(page.locator('.x-pending')).toContainText('不会购买额度')
  await page.getByLabel('同意使用现有套餐额度').check()
  await read.click()
  await expect(page.locator('.tg-preview')).toContainText('可导入 1 位')
  expect(x.calls).toEqual(['start-uploadpost', 'account', 'following:0,all', 'close'])
  expect(x.unexpected).toEqual([])
})
