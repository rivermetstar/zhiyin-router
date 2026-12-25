import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile, stat } from 'node:fs/promises'
import { join, sep } from 'node:path'
const files = []
const version = createHash('sha256')
// Cached responses retain their HTTP headers. Change the offline version
// when the site's CSP or transformation policy changes, even for identical HTML.
version.update(await readFile('dist/_headers'))
let bytes = 0
for (const raw of (await readdir('dist', { recursive: true })).sort()) {
  const name = raw.split(sep).join('/')
  const file = join('dist', raw)
  if (name === 'sw.js' || name === '_headers' || !(await stat(file)).isFile()) continue
  if (/(^|\/)\.|\.map$|\.gguf|\.pem|\.key|\.env|\.log|\.db|\.sqlite/i.test(name)) throw Error('未预期的发布内容 ' + name)
  const buf = await readFile(file)
  if (buf.length > 25 * 1024 * 1024) throw Error('单文件超出静态托管上限 ' + name)
  version.update(name).update(buf)
  if (!name.includes('wllama') && !name.includes('qwen-')) {
    files.push(name)
    bytes += buf.length
  }
}
const worker = await readFile('src/sw.js', 'utf8')
const result = worker.replace('__VERSION__', version.update(worker).digest('hex').slice(0, 16)).replace('__ASSETS__', JSON.stringify(files))
await writeFile('dist/sw.js', result)
console.log('离线资源 ' + files.length + ' 项，共 ' + (bytes / (1024 * 1024)).toFixed(1) + ' MiB')
