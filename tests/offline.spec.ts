import { test, expect } from '@playwright/test'
import { ideas } from '../src/data/demo.ts'

test.use({ serviceWorkers: 'allow' })
test('X file page prepares offline files only on request and can preview contacts offline', async ({ context, page }) => {
  const models: string[] = []
  context.on('request', r => { if (r.url().includes('/models/')) models.push(r.url()) })
  await page.goto('/#x-file')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const install = page.getByRole('button', { name: /缓存离线资源/ })
  await expect(install).toBeVisible()
  expect(models).toEqual([])
  await install.click()
  await expect(page.locator('.offline-info')).toContainText('离线资源已就绪', { timeout: 35000 })
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '用示例预览', exact: true }).click()
  await expect(page.getByText(/可导入 3 位/)).toBeVisible()
})

test('offline PWA reload, BGE model, in-memory incoming share, and one-time consumption', async ({ context, page }) => {
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 35000 })
  const paths = await page.evaluate(async () => {
    const key = (await caches.keys()).find(k => k.startsWith('zhiyin-static/'))!
    return (await (await caches.open(key)).keys()).map(r => new URL(r.url).pathname)
  })
  expect(paths).toContain('/')
  expect(paths).toContain('/models/model_quantized.onnx')
  expect(paths).toContain('/models/vision.onnx')
  expect(paths.some(path => path.includes('/api/') || path.includes('.gguf') || path.includes('receive'))).toBe(false)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.idea').first().click()
  await page.locator('.match').click()
  await expect(page.locator('.caption')).toContainText('BGE')
  await expect(page.locator('article h3')).toHaveText(['林知夏', '陈屿'])
  await page.goto('/#connect')
  await expect(page.getByRole('heading', { name: '试连平台' })).toBeVisible()
  const navigations: string[] = []
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations.push(frame.url()) })
  await page.evaluate(text => {
    const form = document.createElement('form')
    form.action = '/receive'
    form.enctype = 'multipart/form-data'
    form.method = 'POST'
    for (const [name, value] of [['text', text], ['url', 'https://example.test/ai?utm_source=demo']]) {
      const field = document.createElement('input')
      field.type = 'hidden'
      field.name = name
      field.value = value
      form.append(field)
    }
    document.body.append(form)
    form.submit()
  }, ideas[0][0])
  await expect(page.getByLabel('想分享的内容')).toHaveValue(ideas[0][0] + '\nhttps://example.test/ai?utm_source=demo')
  await expect(page.locator('article')).toHaveCount(0)
  expect(navigations.every(url => !url.includes('example.test') && !url.includes('utm'))).toBe(true)
  const id = navigations.find(u => u.includes('#incoming='))
  expect(page.url()).not.toContain('incoming')
  if (id) {
    await page.goto(id)
    await expect(page.locator('.error')).toContainText('分享内容已失效')
  }
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByLabel('想分享的内容')).toHaveValue('')
})
