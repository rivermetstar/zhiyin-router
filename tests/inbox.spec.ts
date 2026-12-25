import { test, expect, type Page } from '@playwright/test'
import { ideas } from '../src/data/demo.ts'
import { makePhoneService } from '../server/duoshan.ts'
import type { BridgeEvent } from '../server/phone-host.ts'

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const current = 'http://127.0.0.1:4286/'
async function createVault(page: Page) {
  await page.getByLabel('创建本机口令').fill('synthetic-device')
  await page.getByLabel('重复口令').fill('synthetic-device')
  await page.locator('dialog input[type=checkbox]').check()
  await press(page, '创建加密空间').click()
  await expect(page.locator('dialog')).toHaveCount(0)
}

test('shortcut discards unsafe inputs, strips URL content, queues a local recommendation, honors pause and never opens a chat', async ({ page }) => {
  const unexpected: string[] = []
  page.on('request', r => {
    if (!r.url().startsWith(current) || r.method() !== 'GET' || /\/api\/review/.test(r.url())) unexpected.push(r.url())
  })
  page.on('popup', () => unexpected.push('popup'))
  await page.goto('/#share=' + encodeURIComponent('验证码 123456'))
  await expect(page).toHaveURL(/#inbox$/)
  await expect(page.getByRole('alert')).toContainText('非敏感')
  await expect(page.locator('body')).not.toContainText('123456')
  const share = (s: string) => page.evaluate(value => { location.hash = 'share=' + encodeURIComponent(value) }, s)
  await share(ideas[0][0])
  await expect(page).toHaveURL(/#inbox$/)
  await expect(page.locator('.inbox-matches')).toContainText('林知夏', { timeout: 24000 })
  const icons = page.locator('.inbox-matches .brand-icon')
  await expect(icons.first()).toBeVisible()
  expect(await icons.evaluateAll(nodes => nodes.every(node => {
    const s = getComputedStyle(node)
    return s.color !== s.backgroundColor
  }))).toBe(true)
  await expect(press(page, '核对推荐')).toBeInViewport()
  await share(ideas[0][0])
  await expect(page.getByRole('alert')).toContainText('已在待确认队列')
  await expect(page.locator('.inbox-list article')).toHaveCount(1)
  await press(page, '暂停分发').click()
  await expect(page.locator('.pause-banner')).toBeVisible()
  await expect(press(page, '加入队列')).toBeDisabled()
  await expect(page.locator('.inbox-matches')).toHaveCount(0)
  await share(ideas[0][1])
  await expect(page.getByRole('alert')).toContainText('未接收')
  await expect(page.locator('.inbox-list article')).toHaveCount(1)
  await press(page, '恢复分发').click()
  await press(page, '核对推荐').click()
  await expect(page.getByRole('heading', { name: '匹配结果' })).toBeVisible()
  await expect(page.getByText('查看草稿').first()).toBeVisible()
  await press(page, '收件箱').click()
  await expect(page.locator('.inbox-list article')).toHaveCount(0)
  await press(page, '用示例试收').click()
  await expect(page.locator('.inbox-list article')).toHaveCount(1)
  await page.reload()
  await expect(press(page, '用示例试收')).toBeVisible()
  await expect(page.locator('.inbox-list article')).toHaveCount(0)
  expect(unexpected).toEqual([])
})

test('clipboard needs a gesture. Explicit carry to an empty vault drops demo names, produces no recipient, lock clears text', async ({ page }) => {
  await page.addInitScript(text => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      readText: async () => { document.body.dataset.pasted = 'yes'; return text },
    } })
  }, ideas[0][0])
  await page.goto('/#inbox')
  await expect(press(page, '粘贴并匹配')).toBeEnabled()
  await expect(page.locator('body')).not.toHaveAttribute('data-pasted')
  await press(page, '粘贴并匹配').click()
  await expect(page.locator('body')).toHaveAttribute('data-pasted', 'yes')
  await expect(page.locator('.queue-copy')).toHaveText(ideas[0][0])
  await press(page, '用我的联系人匹配').click()
  await createVault(page)
  await expect(page.locator('.inbox-list')).toContainText('没有合适的人')
  await expect(page.locator('body')).not.toContainText('林知夏')
  await page.getByLabel('交给助手的内容').fill(ideas[0][1])
  await press(page, '加入队列').click()
  await expect(page.locator('.inbox-list article')).toHaveCount(2)
  await press(page, '我的联系人').click()
  await press(page, '锁定并返回虚拟联系人').click()
  await expect(press(page, '虚拟联系人')).toBeVisible()
  await press(page, '收件箱').click()
  await expect(page.locator('.inbox-list')).toHaveCount(0)
  await expect(page.getByLabel('交给助手的内容')).toHaveValue('')
})

test('duoshan preview is personal-only, strips codes, cannot enter the outgoing queue, does not call a model or read Bluetooth', async ({ page }) => {
  const unexpected: string[] = []
  page.on('request', r => {
    if (!r.url().startsWith(current) || r.method() !== 'GET' || /\/api\/review|\.onnx|\.wasm/.test(r.url())) unexpected.push(r.url())
  })
  await page.goto('/#connect')
  await press(page, '接收 iPhone 多闪提醒').click()
  await expect(page).toHaveURL(/#duoshan$/)
  await press(page, '用虚拟多闪消息试一下').click()
  const notes = page.locator('.duo-notes')
  await expect(notes.locator('article')).toHaveCount(4)
  for (const label of ['约时间', '待回复', '分享内容', '已隐藏']) await expect(notes).toContainText(label)
  await expect(notes).not.toContainText('123456')
  await expect(notes.locator('article button, article a')).toHaveCount(0)
  await press(page, '清空预览').click()
  await expect(notes).toHaveCount(0)
  await press(page, '打开个人空间手动整理').click()
  await createVault(page)
  await page.getByText('手动整理一条消息', { exact: true }).click()
  const field = page.getByLabel('多闪消息预览')
  await field.fill('今晚要不要一起跑步？')
  await press(page, '仅整理给自己').click()
  await expect(field).toHaveValue('')
  await expect(notes).toContainText('约时间')
  await field.fill('手机号 12345678901')
  await press(page, '仅整理给自己').click()
  await expect(notes).not.toContainText('12345678901')
  await press(page, '我的分享').click()
  await expect(page.locator('.inbox-list')).toHaveCount(0)
  await expect(page.getByLabel('交给助手的内容')).toHaveValue('')
  await press(page, '多闪提醒').click()
  await expect(notes.locator('article')).toHaveCount(2)
  await press(page, '暂停分发').click()
  await expect(notes).toHaveCount(0)
  await expect(page.locator('.inbox-pane')).toContainText('已暂停接收')
  await press(page, '恢复分发').click()
  await expect(press(page, '用虚拟多闪消息试一下')).toBeVisible()
  await expect(notes).toHaveCount(0)
  expect(unexpected).toEqual([])
})
// The real browser calls the production session/consent checks. Only the
// native phone host is synthetic. No BLE enumeration or pairing in tests.
test('phone opt-ins, account selection and stop on pause/navigation/lock use the real local session protocol', async ({ page }) => {
  const calls: string[] = []
  let receive = (_e: BridgeEvent) => {}
  const phone = makePhoneService({
    supported: true,
    async check() { calls.push('check'); return true },
    async list() { calls.push('list'); return [{ name: '虚拟手机', id: 'secret-id' }] },
    async open(device, emit) {
      expect(device.id).toBe('secret-id')
      receive = emit
      calls.push('open')
      emit({ kind: 'listening' })
      emit({ kind: 'duoshan', title: '小林', text: '明天一起去打球吗？' })
      return () => { calls.push('close') }
    },
    async stop() {},
  }, true)
  const unexpected: string[] = []
  page.on('request', r => {
    if (!r.url().startsWith(current) || (r.method() !== 'GET' && !r.url().includes('/api/duoshan/')) ||
        /\/api\/review|\.onnx|\.wasm|secret-id/.test(r.url())) unexpected.push(r.url())
  })
  await page.route('**/api/duoshan/*', async route => {
    const req = route.request()
    const headers = await req.allHeaders()
    const body = req.postData()
    if (body) headers['content-length'] = String(Buffer.byteLength(body))
    const result = await phone.endpoint(new Request(req.url(), { method: req.method(), body, headers }))
    const text = await result.text()
    expect(text).not.toContain('secret-id')
    await route.fulfill({ status: result.status, contentType: 'application/json', body: text })
  })
  await page.goto('/#duoshan')
  await press(page, '仅检查本机蓝牙').click()
  await expect(page.getByText('蓝牙可用 · 重新检查')).toBeVisible()
  expect(calls).toEqual(['check'])
  await press(page, '打开个人空间并设置').click()
  await createVault(page)
  const connect = async () => {
    const select = press(page, '选择配对设备')
    await expect(select).toBeDisabled()
    await page.getByLabel(/允许在这台电脑上列出/).check()
    await select.click()
    const start = press(page, '开始接收多闪提醒')
    await expect(start).toBeDisabled()
    await page.getByLabel('选择自己的 iPhone').selectOption({ label: '虚拟手机' })
    await expect(start).toBeDisabled()
    await page.getByLabel(/已核对本人设备/).check()
    await start.click()
    await expect(page.getByText('正在接收多闪提醒')).toBeVisible()
    await expect(page.locator('.duo-notes')).toContainText('明天一起去打球吗')
  }
  await connect()
  await press(page, '清空预览').click()
  await expect(page.locator('.duo-notes')).toHaveCount(0)
  await press(page, '我的分享').click()
  await expect(page.locator('.phone-background')).toContainText('多闪正在接收')
  await expect(press(page, '停止并清空')).toBeVisible()
  await expect(page.locator('.inbox-list')).toHaveCount(0)
  await press(page, '暂停分发').click()
  await expect.poll(() => calls.filter(c => c === 'close').length).toBe(1)
  await press(page, '恢复分发').click()
  await press(page, '多闪提醒').click()
  await connect()
  await press(page, '联系人').click()
  await expect.poll(() => calls.filter(c => c === 'close').length).toBe(2)
  await press(page, '收件箱').click()
  await press(page, '多闪提醒').click()
  await connect()
  await press(page, '我的联系人').click()
  await press(page, '锁定并返回虚拟联系人').click()
  await expect.poll(() => calls.filter(c => c === 'close').length).toBe(3)
  receive({ kind: 'duoshan', title: '小林', text: '延迟通知' })
  await expect(page.locator('body')).not.toContainText('延迟通知')
  expect(calls).toEqual(['check', 'list', 'open', 'close', 'list', 'open', 'close', 'list', 'open', 'close'])
  expect(unexpected).toEqual([])
  await phone.stop()
})
