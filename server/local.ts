import type { Connect, Plugin } from 'vite'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { Readable } from 'node:stream'
import { json, reviewEndpoint } from './review.ts'
import { telegramService } from './telegram.ts'
import { xService } from './x.ts'
import { phoneService } from './duoshan.ts'

const key = () => process.env.ZHIYIN_TEST === 'true' ? '' : process.env.DEEPSEEK_API_KEY ||
  readFile(homedir() + '/.config/zhiyin/deepseek.key', 'utf8').then(s => s.trim()).catch(() => '')

const bucket: number[] = []
export const localApi = (xConnector = xService, phone = phoneService): Connect.NextHandleFunction => async (req, res, next) => {
  const telegram = /^\/api\/telegram\/(status|start|poll|read|cancel)$/.test(req.url ?? '')
  // OAuth returns in a top-level navigation. Only these GETs accept an
  // external navigation. The callback also verifies the cookie, state and URI.
  const callback = req.method === 'GET' &&
    /^\/api\/x\/(callback\/(uploadpost|direct)\?[^#]*|done|stopped)$/.test(req.url ?? '')
  const x = callback || /^\/api\/x\/(status|start|poll|read|cancel)$/.test(req.url ?? '')
  const duo = /^\/api\/duoshan\/(status|check|list|open|poll|clear|stop)$/.test(req.url ?? '')
  if (!telegram && !x && !duo && req.url !== '/api/review' && req.url !== '/api/status') return next()
  const host = req.headers.host ?? ''
  const origin = 'http://' + host
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      (req.method !== 'GET' && req.headers.origin !== origin) ||
      (callback && req.headers['sec-fetch-mode'] && req.headers['sec-fetch-mode'] !== 'navigate') ||
      (!callback && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    res.writeHead(403).end()
    return
  }
  try {
    let response: Response
    if (telegram || x || duo) {
      const init = { method: req.method, headers: req.headers as HeadersInit, duplex: 'half',
        body: req.method === 'POST' ? Readable.toWeb(req) as ReadableStream<Uint8Array> : undefined }
      response = await (duo ? phone : x ? xConnector : telegramService).endpoint(new Request(origin + req.url, init))
    }
    else if (req.url === '/api/status') response = json({ deepseek: Boolean(await key()), local: true })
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
      response = await reviewEndpoint(new Request(origin + req.url, init), await key())
    }
    res.writeHead(response.status, Object.fromEntries(response.headers.entries())).end(await response.text())
  } catch { res.writeHead(500).end() }
}

export function localService(): Plugin {
  const middleware = localApi()
  return {
    name: 'zhiyin-private-loopback',
    configureServer(server) { server.middlewares.use(middleware) },
    configurePreviewServer(server) { server.middlewares.use(middleware) },
  }
}
