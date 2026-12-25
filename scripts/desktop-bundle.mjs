import { build } from 'esbuild'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const target = 'local-runtime'
await mkdir(target, { recursive: true })
const bundle = await build({
  entryPoints: { telegram: 'server/telegram-provider.ts', x: 'server/x-provider.ts' },
  outdir: target, outExtension: { '.js': '.mjs' },
  bundle: true, platform: 'node', format: 'esm', target: 'node22', charset: 'utf8',
  minify: true, keepNames: true, metafile: true, legalComments: 'inline',
  external: ['better-sqlite3'],
})
const included = new Set()
for (const meta of Object.values(bundle.metafile.outputs)) {
  for (const [file, info] of Object.entries(meta.inputs)) {
    if (!file.startsWith('node_modules/') || !info.bytesInOutput) continue
    const root = file.match(/^(node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]
    if (!root || /better-sqlite3|html-parser|markdown-parser|\/sqlite\//.test(file)) {
      throw Error('Unexpected dependency in desktop runtime ' + file)
    }
    included.add(root)
  }
  for (const entry of meta.imports) {
    if (!entry.path.startsWith('node:')) throw Error('External desktop dependency ' + entry.path)
  }
}
for (const name of ['mtcute.wasm', 'mtcute-simd.wasm']) {
  await copyFile(join('node_modules/@mtcute/wasm', name), join(target, name))
}
const notices = []
for (const path of [...included].sort()) {
  const pkg = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'))
  const files = (await readdir(path)).filter(name => /^licen[sc]e(\.|$)|^notice(\.|$)/i.test(name))
  const label = pkg.name + ' ' + pkg.version + ' · ' + pkg.license
  notices.push(label)
  for (const file of files.sort()) notices.push((await readFile(join(path, file), 'utf8')).trim())
  if (!files.length) {
    if (pkg.name !== 'qrcode-generator') throw Error('No license found for ' + label)
    const mit = await readFile('LICENSE', 'utf8')
    notices.push('Copyright (c) 2009 Kazuhiko Arase\n\n' + mit.slice(mit.indexOf('Permission is hereby granted')).trim())
  }
}
await writeFile(join(target, 'THIRD_PARTY.txt'), notices.join('\n\n') + '\n')
console.log('桌面版 Telegram 和 X 连接器已生成，独立于网页构建。')
