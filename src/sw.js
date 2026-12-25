// This worker handles only versioned public assets and explicitly shared input.
// Browser storage for private data belongs to the app. No user request or API result is cached.
const base = self.registration.scope
const prefix = 'zhiyin-static/' + new URL(base).pathname + ':'
const current = prefix + '__VERSION__'
// Some hosts canonicalize /index.html to /. A redirected response cannot be
// returned for a navigation with redirect mode "manual" when going offline.
const assets = new Set(__ASSETS__.map(name => name === 'index.html' ? base : new URL(name, base).href))
const inbox = new Map()
const sharePath = new URL('receive', base).pathname
const shellPath = new URL('index.html', base).pathname

// Retry only the individual public file that failed. In particular, never
// repeat a share, an account request, or a POST due to a connection drop.
async function storeAsset(cache, url) {
  for (let attempt = 0; ; attempt++) {
    try {
      await cache.add(new Request(url, {
        credentials: 'omit', redirect: 'error',
        cache: !attempt && url.startsWith(base + 'assets/') ? 'default' : 'no-cache',
      }))
      return
    } catch (error) {
      if (attempt >= 2 || !['TypeError', 'NetworkError', 'AbortError'].includes(error?.name)) throw error
      await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)))
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(current)
    const items = [...assets]
    try {
      // Limit simultaneous fetches on mobile. If any item fails, leave the prior installation untouched.
      for (let i = 0; i < items.length; i += 8) {
        await Promise.all(items.slice(i, i + 8).map(url => storeAsset(cache, url)))
      }
    } catch (e) { await caches.delete(current); throw e }
  })())
})
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== current) await caches.delete(key)
  await self.clients.claim()
})()))

async function receive(request) {
  if (Number(request.headers.get('Content-Length')) > 42 * 1024 * 1024) return new Response('文件过大', { status: 413 })
  const values = await request.formData()
  const strings = ['title', 'text', 'url'].map(k => values.get(k)).filter(v => typeof v === 'string' && v)
  const file = values.get('media')
  const id = crypto.randomUUID()
  const now = Date.now()
  for (const [key, record] of inbox) if (now - record.time > 60000) inbox.delete(key)
  if (inbox.size >= 3) inbox.delete(inbox.keys().next().value)
  inbox.set(id, { text: [...new Set(strings)].join('\n').slice(0, 3000),
    file: file instanceof File && file.size <= 40 * 1024 * 1024 ? file : undefined, time: now })
  return Response.redirect(base + '#incoming=' + id, 303)
}
self.addEventListener('message', e => {
  if (!e.source?.url.startsWith(base) || !e.ports[0]) return
  const item = inbox.get(e.data?.incoming)
  inbox.delete(e.data?.incoming)
  e.ports[0].postMessage(item && Date.now() - item.time < 60000 ? item : null)
})

self.addEventListener('fetch', e => {
  const req = e.request
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (req.method === 'POST' && url.pathname === sharePath && req.mode === 'navigate') {
    e.respondWith(receive(req).catch(() => Response.redirect(base + '#incoming=expired', 303)))
    return
  }
  if (req.method !== 'GET' || req.headers.has('range')) return
  const key = req.mode === 'navigate' && (url.pathname === new URL(base).pathname || url.pathname === shellPath) ? base : req.url
  if (!assets.has(key)) return
  e.respondWith(caches.open(current).then(cache => cache.match(key)).then(res => res ?? fetch(req)))
})
