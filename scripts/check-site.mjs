// Check only public files from our own published site, with no browser
// cookies, account login, local APIs or automatic redirects.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const base = new URL(process.env.ZHIYIN_SITE || 'https://www.quicktestapp.com/')
if (base.protocol !== 'https:' || !base.href.endsWith('/') ||
  base.username || base.password || base.search || base.hash) throw Error('需要以 / 结尾的公开 HTTPS 站点地址')

for (const [path, file, accept] of [
  ['', 'index.html', 'text/html,application/xhtml+xml'],
  ['sw.js', 'sw.js', 'text/javascript,*/*'],
]) {
  const expected = await readFile('dist/' + file)
  const response = await fetch(new URL(path, base), {
    redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(30000),
    headers: { accept, 'accept-language': 'zh-CN,zh;q=0.9', 'user-agent': 'Mozilla/5.0 (compatible; ZhiyinReleaseCheck/1.0)' },
  })
  assert.equal(response.status, 200, file + ' 未成功发布')
  if (!path) {
    const cache = response.headers.get('cache-control') ?? ''
    const policy = response.headers.get('content-security-policy') ?? ''
    assert.match(cache, /\bno-transform\b/i, '首页需禁止托管商改写')
    assert.match(policy, /(?:^|;\s*)script-src 'self' 'wasm-unsafe-eval' blob:(?:;|$)/, '请复核脚本来源')
    assert.match(policy, /(?:^|;\s*)connect-src 'self' blob:(?:;|$)/, '请复核连接范围')
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  }
  const actual = Buffer.from(await response.arrayBuffer())
  assert.ok(actual.equals(expected), file + ' 与本次构建不同，请检查缓存版本和托管平台注入')
  console.log(file, '与本次构建一致')
}
