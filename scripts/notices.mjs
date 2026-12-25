import { readFile, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const read = p => readFile(p, 'utf8')
const texts = new Map()
const add = (name, value) => {
  const block = value.trim().replaceAll('\r\n', '\n')
  if (!texts.has(block)) texts.set(block, [])
  texts.get(block).push(name)
}
const lock = JSON.parse(await read('package-lock.json'))
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev || entry.devOptional || /^node_modules\/(?:@types\/|undici-types|csstype)/.test(path)) continue
  const label = path.slice('node_modules/'.length) + ' ' + entry.version
  const files = (await readdir(path)).filter(name => /^licen[sc]e(\.|$)|^notice(\.|$)/i.test(name))
  for (const name of files.sort()) add(label, await read(join(path, name)))
  if (!files.length) {
    if (/\/onnxruntime-(web|common)$/.test(path)) add(label, await read('licenses/ONNX-Runtime-MIT.txt'))
    else if (path === 'node_modules/guid-typescript') add(label, await read('licenses/guid-typescript-ISC.txt'))
    else throw Error('需要检查新增运行依赖的许可 ' + label)
  }
}
for (const name of (await readdir('licenses')).sort()) add(name, await read(join('licenses', name)))
const full = [await read('LICENSE'), await read('THIRD_PARTY.md')]
for (const [notice, packages] of texts) full.push('='.repeat(68) + '\n' + packages.join('\n') + '\n\n' + notice)
await writeFile('dist/THIRD_PARTY.txt', full.join('\n\n') + '\n')
console.log('第三方声明已生成')
