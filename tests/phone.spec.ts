import { test, expect } from '@playwright/test'

test('one phone selected on demand without automatic navigation, saving or guessing a country', async ({ page }) => {
  const transfers: string[] = []
  page.on('request', req => {
    if (!req.url().startsWith('http://127.0.0.1:4286/') || req.method() !== 'GET' || /\/models\/|\.wasm|\/api\//.test(req.url())) transfers.push(req.url())
  })
  await page.addInitScript(() => {
    window.open = url => { document.body.dataset.link = String(url); return null }
    Object.defineProperty(navigator, 'contacts', { configurable: true, value: {
      select: async (properties: string[], options: { multiple: boolean }) => {
        document.body.dataset.ask = JSON.stringify([properties, options])
        if (document.body.dataset.block === 'yes') throw new DOMException('Denied', 'NotAllowedError')
        return [{ tel: ['202.555.0111', 'tel:+12025550112'], name: ['不应出现的名字'] }]
      },
    } })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => { document.body.dataset.clip = text },
    } })
  })
  await page.goto('/#connect')
  const pick = page.getByText('选号码', { exact: true })
  const contact = page.getByText('从手机选择一人')
  const target = page.locator('#trial-target')
  await pick.click()
  await expect(page.locator('body')).not.toHaveAttribute('data-ask')
  await contact.click()
  await expect(page.locator('body')).toHaveAttribute('data-ask', '[["tel"],{"multiple":false}]')
  await expect(page.locator('body')).not.toContainText('不应出现的名字')
  await expect(page.getByText('需要国家或地区码').locator('..').locator('..')).toBeDisabled()
  await page.getByLabel('补充国家或地区码').fill('+1')
  await page.getByText('+12025550111', { exact: true }).click()
  await expect(target).toHaveValue('+12025550111')
  await expect(page.locator('body')).not.toHaveAttribute('data-link')
  await page.locator('#trial-draft').fill('@example 试试')
  await expect(page.locator('.platform-check')).toContainText('关闭预填')
  await page.locator('.check-operations .primary').click()
  await expect(page.locator('body')).toHaveAttribute('data-clip', '@example 试试')
  await expect(page.locator('body')).toHaveAttribute('data-link', 'https://t.me/+12025550111')
  await page.evaluate(() => { document.body.dataset.block = 'yes' })
  await pick.click()
  await contact.click()
  await expect(page.locator('dialog')).toContainText('未获准读取')
  await page.getByLabel('关闭').click()
  await expect(target).toHaveValue('+12025550111')
  await page.locator('.channel-tabs button').nth(1).click()
  await expect(pick).toHaveCount(0)
  await page.reload()
  await expect(target).toHaveValue('')
  expect(transfers).toEqual([])
})

test('vCard fallback consumes one local file. A bundle and a cancelled selection do not change the target', async ({ page }) => {
  const unexpected: string[] = []
  page.on('request', r => {
    if (r.method() !== 'GET' || !r.url().startsWith('http://127.0.0.1:4286/') || /1202555|\.vcf|\/api\//.test(r.url())) unexpected.push(r.url())
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'contacts', { configurable: true, value: undefined })
    window.open = url => { document.body.dataset.link = String(url); return null }
  })
  await page.goto('/#connect')
  await page.locator('.channel-tabs button').last().click()
  const pick = page.getByText('选号码', { exact: true })
  const target = page.locator('#trial-target')
  const input = page.getByLabel('本机名片')
  const data = 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:不应展示的姓名\r\nTEL;TYPE=CELL:+1 202 555 0141\r\nURL:https://example.invalid/test.vcf\r\nEND:VCARD\r\n'
  const upload = (text: string) => input.setInputFiles({ name: 'test.vcf', mimeType:'text/vcard', buffer: Buffer.from(text) })
  await pick.click()
  await expect(page.getByText('从手机选择一人')).toHaveCount(0)
  await upload(data + data)
  await expect(page.locator('dialog')).toContainText('不能使用整本通讯录')
  await upload(data)
  await expect(page.getByText('+12025550141', { exact: true })).toBeVisible()
  await expect(page.locator('dialog')).not.toContainText('不应展示的姓名')
  await page.getByLabel('关闭').click()
  await expect(target).toHaveValue('')
  await pick.click()
  await upload(data)
  await page.getByText('+12025550141', { exact: true }).click()
  await expect(target).toHaveValue('+12025550141')
  await expect(page.locator('body')).not.toHaveAttribute('data-link')
  await page.locator('.check-operations .primary').click()
  await expect(page.locator('body')).toHaveAttribute('data-link', /^https:\/\/wa.me\/12025550141\?text=/)
  await page.getByLabel('暂停分发').click()
  await expect(pick).toBeDisabled()
  expect(unexpected).toEqual([])
})
