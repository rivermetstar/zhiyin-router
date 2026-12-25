import type { Connect, Plugin } from 'vite'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { Readable } from 'node:stream'
import { json, reviewEndpoint } from './review.ts'

const key = () => process.env.ZHIYIN_TEST === 'true' ? '' : process.env.DEEPSEEK_API_KEY ||
  readFile(homedir() + '/.config/zhiyin/deepseek.key', 'utf8').then(s => s.trim()).catch(() => '')

const bucket: number[] = []
const middleware: Connect.NextHandleFunction = async (req, res, next) => {
  if (req.url !== '/api/review' && req.url !== '/api/status') return next()
  const host = req.headers.host ?? ''
  const origin = 'http://' + host
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      (req.method !== 'GET' && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    res.writeHead(403).end()
    return
  }
  try {
    const token = await key()
    let response: Response
    if (req.url === '/api/status') response = json({ deepseek: Boolean(token), local: true })
    else {
      const now = Date.now()
      while (bucket.length && now - bucket[0] > 60_000) bucket.shift()
      if (bucket.length >= 8) { res.writeHead(429).end(); return }
      bucket.push(now)
      if (req.method !== 'POST') { res.writeHead(405).end(); return }
      const init = {
        method: 'POST', headers: req.headers as HeadersInit,
        body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: 'half',
      }
      response = await reviewEndpoint(new Request(origin + req.url, init), token)
    }
    res.writeHead(response.status, Object.fromEntries(response.headers.entries())).end(await response.text())
  } catch { res.writeHead(500).end() }
}

export function localService(): Plugin {
  return {
    name: 'zhiyin-private-loopback',
    configureServer(server) { server.middlewares.use(middleware) },
    configurePreviewServer(server) { server.middlewares.use(middleware) },
  }
}
