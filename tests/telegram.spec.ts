import { test, expect, type Page } from '@playwright/test'
import { ideas } from '../src/data/demo.ts'
import { makeTelegramService, type TelegramPort } from '../server/telegram.ts'

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const headings = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const virtualBook = [
  { user_id: 7234315000, first_name: '虚构朋友甲', phone_number: '+1 (202) 555-0118', allowed: true, interests: '猜测的兴趣' },
  { user_id: 7234315001, first_name: '虚构朋友乙' },
  { user_id: 7234315000, first_name: '姓名变更', phone_number: '12025550114' },
  { date: '2021-08-03' },
]
const password = 'testing-local-only'
const file = (extra = {}) => ({ name: 'result.json', mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ contacts: { list: virtualBook },
    frequent_contacts: { list: [{ name: '不应出现的常聊对象' }] }, ...extra })) })
async function createVault(page: Page) {
  await page.getByLabel('创建本机口令').fill(password)
  await page.getByLabel('重复口令').fill(password)
  await page.locator('dialog input[type=checkbox]').check()
  await press(page, '创建加密空间').click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(press(page, '我的联系人')).toBeVisible()
}

test('Telegram walkthrough does not require credentials, personal storage, inference or a remote connection', async ({ page }) => {
  const unexpected: string[] = []
  page.on('request', req => {
    if (!req.url().startsWith('http://127.0.0.1:4286/') || req.method() !== 'GET' || /models\/|\.wasm|\/api\/(?!telegram\/status)/.test(req.url())) unexpected.push(req.url())
  })
  await page.goto('/#connect')
  await page.getByText('从 Telegram 批量导入联系人', { exact: true }).click()
  await expect(page).toHaveURL(/#telegram$/)
  await expect(headings(page, '从 Telegram 批量导入')).toBeVisible()
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await press(page, '用示例预览').click()
  await expect(page.locator('.tg-preview')).toContainText('可导入 3 位 · 重复 1 位')
  await press(page, '取消全选').click()
  await page.getByLabel('筛选导入联系人').fill('小野')
  await press(page, '选中搜索结果').click()
  await expect(page.locator('.tg-count')).toContainText('已选 1 位')
  await expect(page.locator('.tg-preview .primary')).toHaveText('结束示例，返回导入')
  await press(page, '结束示例，返回导入').click()
  await press(page, '返回联系人').click()
  await expect(page.locator('.contacts')).not.toContainText('小野')
  await press(page, '导入').click()
  await page.getByText('从 Telegram 批量导入', { exact: true }).click()
  await expect(page).toHaveURL(/#telegram$/)
  expect(unexpected).toEqual([])
})

test('personal import is encrypted, cancelable, deduplicated and disabled until approved. No external messages', async ({ page }) => {
  const outgoing: string[] = []
  page.on('request', r => {
    if (!r.url().startsWith('http://127.0.0.1:4286/') || r.method() !== 'GET' || /1202555|7234315|\/api\/review/.test(r.url())) outgoing.push(r.url())
  })
  await page.goto('/#telegram')
  await press(page, '打开个人空间并导入').click()
  await createVault(page)
  const input = page.getByLabel('Telegram 联系人文件')
  await input.setInputFiles(file({ chats: { list: [{ messages: ['不应出现的聊天记录'] }] } }))
  await expect(page.locator('main')).toContainText('文件含聊天记录')
  await expect(page.locator('body')).not.toContainText('不应出现')
  await input.setInputFiles(file())
  await expect(page.locator('.tg-preview')).toContainText('可导入 2 位 · 重复 1 位 · 无有效资料 1 位')
  await expect(page.locator('.tg-preview')).not.toContainText('+12025550118')
  await press(page, '显示完整号码').click()
  await expect(page.locator('.tg-preview')).toContainText('+12025550118')
  await press(page, '隐藏完整号码').click()
  await expect(page.locator('.tg-preview')).not.toContainText('+12025550118')
  await expect(page.locator('.tg-preview')).not.toContainText('不应出现')
  await expect(press(page, '确认导入 2 位')).toBeDisabled()
  await press(page, '放弃预览并返回').click()
  await input.setInputFiles(file())
  await page.getByLabel('所选朋友的共同兴趣').fill('认知科学、AI 与人')
  await page.getByLabel(/我已获准在本机保存/).check()
  await press(page, '确认导入 2 位').click()
  await expect(page.locator('.profile-line')).toHaveCount(2)
  await expect(page.locator('.contacts')).toContainText('待补账号')
  await expect(page.getByText('已停用', { exact: true })).toHaveCount(2)
  await expect(page.locator('.contacts')).not.toContainText('猜测的兴趣')
  await press(page, '导入').click()
  await page.getByText('从 Telegram 批量导入', { exact: true }).click()
  await input.setInputFiles(file())
  await expect(page.locator('.tg-preview')).toContainText('没有可新增的联系人')
  await press(page, '放弃预览并返回').click()
  await press(page, '返回联系人').click()

  const share = async () => {
    await page.locator('nav').getByText('分享').click()
    await page.getByLabel('想分享的内容').fill(ideas[0][0])
    await press(page, '匹配知音').click()
  }
  await share()
  await expect(headings(page, '没有合适的人')).toBeVisible()
  await page.locator('nav').getByText('联系人').click()
  await page.locator('.profile-line').filter({ hasText: '虚构朋友甲' }).click()
  await page.getByLabel('允许使用Telegram', { exact: true }).check()
  await page.getByLabel('我已获准联系此人，允许参与匹配').check()
  await press(page, '保存联系人').click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await share()
  await press(page, '查看草稿').click()
  await expect(press(page, '打开 Telegram')).toBeDisabled()
  await page.locator('label').filter({ hasText: '我已核对' }).getByRole('checkbox').check()
  await page.evaluate(() => {
    window.open = () => ({ location: { replace: (value: string) => { document.body.dataset.stub = value } }, close: () => {} }) as unknown as Window
  })
  await press(page, '打开 Telegram').click()
  await expect(page.locator('body')).toHaveAttribute('data-stub', /^https:\/\/t.me\/\+12025550118\?text=/)
  const saved = await page.evaluate(async () => new Promise<string>(resolve => {
    const db = indexedDB.open('zhiyin-local-v1')
    db.onsuccess = () => {
      const row = db.result.transaction('spaces').objectStore('spaces').get('personal')
      row.onsuccess = () => resolve(JSON.stringify(row.result))
    }
  }))
  expect(saved).toContain('ciphertext')
  expect(saved).not.toMatch(/虚构朋友|1202555|7234315/)
  await page.reload()
  await expect(press(page, '虚拟联系人')).toBeVisible()
  expect(outgoing).toEqual([])
})
// Keep the real HTTP state machine in the loop. Only the Telegram network transport is synthetic.
async function installPort(page: Page) {
  const calls: string[] = []
  let accept: (who: string) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const port: TelegramPort = {
    async login(signal, update) {
      calls.push('login')
      update({ phase: 'qr', image: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', expires: Date.now() + 30000 })
      return new Promise((ok, no) => {
        accept = ok
        reject = no
        signal.addEventListener('abort', () => no(Error('abort')))
      })
    },
    async contacts() { calls.push('read'); return virtualBook },
    async logout() { calls.push('logout') },
    async destroy() { calls.push('destroy') },
  }
  const broker = makeTelegramService(async () => ({ apiId: 1, apiHash: 'b'.repeat(32) }), async () => port)
  await page.route('**/api/telegram/*', async route => {
    const req = route.request()
    const headers = await req.allHeaders()
    const body = req.postData() ?? undefined
    if (body) headers['content-length'] = String(Buffer.byteLength(body))
    const result = await broker.endpoint(new Request(req.url(), { method: req.method(), body, headers }))
    await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: await result.text() })
  })
  return { calls, scan: () => accept('手机号尾号 0100'), twoStep: () => reject({ text: 'SESSION_PASSWORD_NEEDED' }) }
}

test('simulated scan still needs consent before contact access, returns to local preview after logout', async ({ page }) => {
  const port = await installPort(page)
  await page.goto('/#telegram')
  await expect(headings(page, '用手机扫码登录')).toBeVisible()
  expect(port.calls).toEqual([])
  await press(page, '先解锁个人空间').click()
  await createVault(page)
  const login = press(page, '获取登录二维码')
  await expect(login).toBeDisabled()
  await page.getByLabel(/我了解设备登录/).check()
  await login.click()
  await expect(page.getByAltText(/临时 Telegram 登录二维码/)).toBeVisible()
  expect(port.calls).toEqual(['login'])
  port.scan()
  await expect(page.locator('.tg-login')).toContainText('手机号尾号 0100')
  await expect(page.locator('.tg-qr')).toHaveCount(0)
  expect(port.calls).toEqual(['login'])
  await press(page, '确认读取联系人并退出登录').click()
  await expect(page.locator('.tg-preview')).toContainText('已退出本次 Telegram 登录')
  await expect(page.locator('.tg-preview')).toContainText('虚构朋友甲')
  expect(port.calls).toEqual(['login', 'read', 'logout', 'destroy'])
  await press(page, '放弃预览并返回').click()
  await press(page, '返回联系人').click()
  await expect(page.locator('.profile-line')).toHaveCount(0)
})

test('login dismissal, two-step verification and navigation all close a simulated client without reading contacts', async ({ page }) => {
  const port = await installPort(page)
  await page.goto('/#telegram')
  await press(page, '先解锁个人空间').click()
  await createVault(page)
  const start = async () => {
    await page.getByLabel(/我了解设备登录/).check()
    await press(page, '获取登录二维码').click()
    await expect(page.locator('.tg-qr')).toBeVisible()
  }
  await start()
  await press(page, '取消并断开').click()
  await expect(press(page, '获取登录二维码')).toBeDisabled()
  expect(port.calls).toEqual(['login', 'logout', 'destroy'])
  await start()
  port.twoStep()
  await expect(page.locator('.tg-login')).toContainText('两步验证')
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await start()
  await page.locator('nav').getByText('联系人').click()
  await expect.poll(() => port.calls).toEqual(Array(3).fill(['login', 'logout', 'destroy']).flat())
})

test('loopback middleware rejects other origins, malformed actions and unconfigured login', async ({ request }) => {
  const url = '/api/telegram/start'
  const headers = { origin: 'http://127.0.0.1:4286', 'x-zhiyin-action': 'telegram-import' }
  const data = { consent: true }
  expect((await request.post(url, { data, headers: { ...headers, origin: 'https://other.invalid' } })).status()).toBe(403)
  expect((await request.post(url, { data, headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } })).status()).toBe(403)
  expect((await request.post(url, { data, headers: { origin: headers.origin } })).status()).toBe(403)
  expect((await request.post(url, { data, headers })).status()).toBe(503)
  expect((await request.get('/api/telegram/send')).status()).toBe(404)
  expect((await request.get('/local-runtime/telegram.mjs')).status()).toBe(404)
  const status = await request.get('/api/telegram/status')
  expect(await status.json()).toEqual({ available: false })
  expect(status.headers()['cache-control']).toBe('no-store')
})
test('batch matching is separate and opt-in for fresh routable contacts only', async ({ page }) => {
  await page.goto('/#telegram')
  await press(page, '打开个人空间并导入').click()
  await createVault(page)
  await page.getByLabel('Telegram 联系人文件').setInputFiles(file({ contacts: { list: [
    ...virtualBook, { first_name: '虚构朋友丙', phone_number: '12025550144' },
  ] } }))
  await page.getByLabel(/我已获准在本机保存/).check()
  await press(page, '确认导入 3 位').click()
  await expect(page.getByText('已停用', { exact: true })).toHaveCount(3)
  await page.getByText('一起设置兴趣和联系权限').click()
  await expect(page.locator('dialog')).not.toContainText('虚构朋友乙')
  await expect(press(page, '启用 0 位参与匹配')).toBeDisabled()
  await press(page, '全选').click()
  await page.getByLabel(/我已核对所选账号/).check()
  await press(page, '启用 2 位参与匹配').click()
  await expect(page.locator('dialog')).toContainText('请填写感兴趣的话题')
  await page.getByLabel('补充共同兴趣').fill('摄影')
  await expect(press(page, '启用 2 位参与匹配')).toBeDisabled()
  await page.getByLabel(/我已核对所选账号/).check()
  await press(page, '启用 2 位参与匹配').click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.getByText('已停用', { exact: true })).toHaveCount(1)
  await expect(page.locator('.profile-line').filter({ hasText: '摄影' })).toHaveCount(2)
  await expect(page.locator('.tg-fresh')).toHaveCount(0)
})
