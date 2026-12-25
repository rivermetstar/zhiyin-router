import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { resolve } from 'node:path'

const bge = 'https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/75c43b069aac4d136ba6bc1122f995fedcfd2781/'
const directory = resolve('public/models')
const models = [
  ['model_quantized.onnx', bge + 'onnx/model_quantized.onnx', '15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc'],
  ['tokenizer.json', bge + 'tokenizer.json', '48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26'],
  ['tokenizer_config.json', bge + 'tokenizer_config.json', 'e6f3b96db926a37d4039995fbf5ad17de158dfb8f6343d607e4dbaad18d75f5a'],
  ['vision.onnx', 'https://media.githubusercontent.com/media/onnx/models/main/validated/vision/classification/mobilenet/model/mobilenetv2-12-int8.onnx', 'cc028fe6cae7bc11a4ff53cfc9b79c920e8be65ce33a904ec3e2a8f66d77f95f'],
]
const digest = data => createHash('sha256').update(data).digest('hex')
await mkdir(directory, { recursive: true })
for (const [file, url, expected] of models) {
  const path = resolve(directory, file)
  const bytes = await readFile(path).catch(e => { if (e.code !== 'ENOENT') throw e })
  if (!bytes) {
    console.log('正在获取已固定版本的 ' + file)
    const result = await fetch(url, { signal: AbortSignal.timeout(240000) })
    if (!result.ok) throw Error('模型下载失败 ' + file + ' HTTP ' + result.status)
    const downloaded = Buffer.from(await result.arrayBuffer())
    if (digest(downloaded) !== expected) throw Error(file + ' 校验失败，已丢弃下载')
    await writeFile(path + '.partial', downloaded)
    await rename(path + '.partial', path)
  } else if (digest(bytes) !== expected) throw Error(file + ' 与公开模型不符，请检查后重新获取')
}
console.log('本地模型及分词器校验完成')
