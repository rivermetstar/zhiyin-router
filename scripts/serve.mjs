// No dependency installation is needed to run a prebuilt local package.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { resolve, extname, sep } from 'node:path'
import { localApi } from '../server/local.ts'
import { telegramService } from '../server/telegram.ts'
import { xService } from '../server/x.ts'
import { phoneService } from '../server/duoshan.ts'

const port = Number(process.env.ZHIYIN_PORT ?? 4280)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid port')
const publicDir = fileURLToPath(new URL('../dist/', import.meta.url))
const url = 'http://127.0.0.1:' + port + '/'
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
}
const policies = Object.fromEntries((await readFile(publicDir + '_headers', 'utf8')).split('\n/sw.js')[0]
  .split('\n').slice(1).filter(line => line.includes(':')).map(line => {
    const colon = line.indexOf(':')
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
  }))
const service = localApi()
const server = createServer(async (req, res) => {
  for (const [k,v] of Object.entries(policies)) res.setHeader(k, v)
  try {
    if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host)) {
      res.writeHead(403).end()
      return
    }
    if (req.url.startsWith('/api/')) {
      await service(req, res, () => res.writeHead(404).end())
      return
    }
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405).end(); return }
    const pathname = new URL(req.url, url).pathname
    const name = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1))
    if (name.includes('\\') || name.split('/').some(s => !s || s.startsWith('.'))) { res.writeHead(400).end(); return }
    const path = resolve(publicDir, name)
    const type = types[extname(path)]
    if (!path.startsWith(resolve(publicDir) + sep) || !type) { res.writeHead(404).end(); return }
    const info = await stat(path)
    if (!info.isFile()) { res.writeHead(404).end(); return }
    const etag = '"' + info.size + '-' + Math.round(info.mtimeMs) + '"'
    res.setHeader('Cache-Control', name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
    res.setHeader('ETag', etag)
    if (req.headers['if-none-match'] === etag) { res.writeHead(304).end(); return }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size })
    if (req.method === 'HEAD') res.end()
    else await pipeline(createReadStream(path), res)
  } catch {
    if (!res.headersSent) res.writeHead(404)
    res.end()
  }
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  server.close()
  await Promise.all([telegramService.stop(), xService.stop(), phoneService.stop()])
  process.exit(0)
})
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? '端口已被使用。若已启动知音路由，请直接访问 ' + url : '本地启动失败')
  process.exitCode = 1
})
const launch = process.argv.includes('--open')
function openWindow() {
  const cmd = process.platform === 'win32' ? 'rundll32.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}
async function alreadyRunning() {
  // Double-clicking a launcher should reuse a running local copy. Don't open
  // an unrelated process or follow a redirect from an occupied port.
  const options = { signal: AbortSignal.timeout(1600), redirect: 'error', credentials: 'omit' }
  try {
    const manifest = await fetch(url + 'manifest.webmanifest', options)
    const bytes = Number(manifest.headers.get('content-length'))
    if (!manifest.ok || !Number.isInteger(bytes) || bytes < 1 || bytes >= 8192 ||
        !manifest.headers.get('content-type')?.startsWith('application/manifest+json')) return false
    const data = await manifest.json()
    if (data.name !== '知音路由' || data.scope !== './') return false
    const status = await fetch(url + 'api/duoshan/status', options)
    return status.ok && typeof (await status.json()).windows === 'boolean'
  } catch { return false }
}
if (launch && await alreadyRunning()) {
  console.log('知音路由已在本机运行 ' + url)
  openWindow()
} else {
  server.listen(port, '127.0.0.1', () => {
    console.log('知音路由 · 仅在本机运行 ' + url)
    console.log('保持此窗口打开，按 Ctrl+C 停止。')
    if (launch) openWindow()
  })
}
