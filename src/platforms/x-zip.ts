import { ZipReader, BlobReader } from '@zip.js/zip.js/index-native.js'
import { readXArchive, maxXBytes, maxXRows } from './x-import.ts'
import type { XRow } from '../../server/x.ts'

const invalid = '无法读取压缩包。请在本机解压，仅选择 data/following.js。'
const full = '关注文件过大。请在本机解压，分批选择关注文件。'

// Seek to the archive directory and extract only the exact following files.
// Don't expand the whole ZIP, write any path to disk or interpret JavaScript.
export async function readXZip(blob: Blob): Promise<XRow[]> {
  const zip = new ZipReader(new BlobReader(blob), {
    useWebWorkers: false, useCompressionStream: true, checkSignature: true, checkOverlappingEntry: true,
  })
  let bytes = 0, entries = 0
  const files = new Set<number>()
  const rows: XRow[] = []
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (++entries > 150000) throw Error(full)
      const part = /^(?:[a-z0-9][a-z0-9 _.-]*\/)?data\/following(?:[-_]?part(\d+))?\.js$/i.exec(entry.filename)
      if (!part || entry.directory) continue
      const index = Number(part[1] || 0)
      if (!Number.isSafeInteger(index) || files.has(index) || entry.encrypted || ![0, 8].includes(entry.compressionMethod)) throw Error(invalid)
      if (files.size >= 100 || entry.uncompressedSize > maxXBytes - bytes || entry.compressedSize > maxXBytes + 65536) throw Error(full)
      files.add(index)
      const decoder = new TextDecoder('utf-8', { fatal: true })
      let text = ''
      const sink = new WritableStream<Uint8Array>({ write(chunk) {
        bytes += chunk.byteLength
        if (bytes > maxXBytes) throw Error(full)
        text += decoder.decode(chunk, { stream: true })
      } })
      await entry.getData(sink)
      rows.push(...readXArchive(text + decoder.decode()))
      if (rows.length > maxXRows) throw Error('每批最多导入 10,000 位关注对象。')
    }
    if (!files.size) throw Error('压缩包里没有 data/following.js，请选择 X 官方数据存档。')
    for (let i = 0; i < files.size; i++) if (!files.has(i)) throw Error('关注文件不完整，请检查存档分卷。')
    return rows
  } catch (e) {
    if (e instanceof Error && (e.message === full || e.message.startsWith('每批最多导入') || e.message.startsWith('压缩包里没有') || e.message.startsWith('关注文件不完整'))) throw e
    throw Error(invalid)
  } finally { await zip.close().catch(() => {}) }
}
