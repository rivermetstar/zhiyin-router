import * as ort from 'onnxruntime-web/wasm'
import runtime from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { Tokenizer } from '@huggingface/tokenizers'
import { embedBatch } from './embedding.ts'
import { inferTags } from './vision.ts'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(runtime, self.location.origin).href }
ort.env.logLevel = 'error'

async function asset(file: string) {
  const response = await fetch(import.meta.env.BASE_URL + 'models/' + file, { credentials: 'omit' })
  if (!response.ok) throw Error('无法读取本地模型')
  return response
}
async function session(file: string) {
  const weights = await (await asset(file)).arrayBuffer()
  return ort.InferenceSession.create(weights, { executionProviders: ['wasm'] })
}
async function loadText() {
  const [model, spec, config] = await Promise.all([
    session('model_quantized.onnx'),
    asset('tokenizer.json').then(r => r.json()),
    asset('tokenizer_config.json').then(r => r.json()),
  ])
  return { model, tokenizer: new Tokenizer(spec, config) }
}
let textModel: ReturnType<typeof loadText> | undefined
let vision: ReturnType<typeof session> | undefined
const cache = new Map<string, Float32Array>()

async function embeddings(texts: string[]) {
  const { model, tokenizer } = await (textModel ??= loadText())
  const missing = [...new Set(texts.filter(t => !cache.has(t)))]
  const current = new Map(cache)
  for (let i = 0; i < missing.length; i += 6) {
    const batch = missing.slice(i, i + 6)
    const vectors = await embedBatch(model, tokenizer, batch)
    batch.forEach((s, j) => {
      current.set(s, vectors[j])
      // The first item is the transient query. Only retain profiles for reuse.
      if (s !== texts[0]) cache.set(s, vectors[j])
    })
  }
  while (cache.size > 512) cache.delete(cache.keys().next().value!)
  return texts.map(t => current.get(t)!)
}

async function imageHints(frames: Float32Array[]) {
  const model = await (vision ??= session('vision.onnx'))
  const tags = new Set<string>()
  for (const frame of frames) {
    const out = await model.run({ input: new ort.Tensor('float32', frame, [1, 3, 224, 224]) })
    for (const label of inferTags(out.output.data as Float32Array)) tags.add(label)
    out.output.dispose()
  }
  return [...tags]
}

let queue = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<{ id: number; texts?: string[]; frames?: Float32Array[] }>) => {
  // Sessions are shared only within this worker. Serial calls bound memory on mobile.
  queue = queue.then(async () => {
    try {
      const result = data.frames ? await imageHints(data.frames) : await embeddings(data.texts ?? [])
      self.postMessage({ id: data.id, result })
    } catch {
      if (data.frames) vision = undefined
      else textModel = undefined
      self.postMessage({ id: data.id, error: '本地模型暂不可用' })
    }
  })
}
