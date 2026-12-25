import type { Tokenizer } from '@huggingface/tokenizers'
import { Tensor, type InferenceSession } from 'onnxruntime-web/wasm'

export function cosine(a: Float32Array, b: Float32Array) {
  let score = 0
  for (let i = 0; i < a.length; i++) score += a[i] * b[i]
  return Math.min(1, Math.max(-1, score))
}

// BGE-small-zh-v1.5, first token pooling followed by L2 normalization.
export async function embedBatch(model: InferenceSession, tokenizer: Tokenizer, texts: string[]) {
  const rows = texts.map(s => {
    const { ids } = tokenizer.encode(s, { add_special_tokens: true })
    if (ids.length > 128) return [...ids.slice(0, 127), ids[ids.length - 1]]
    return ids
  })
  const n = Math.max(...rows.map(row => row.length))
  const size = rows.length * n
  const ids = new BigInt64Array(size)
  const mask = new BigInt64Array(size)
  rows.forEach((row, i) => row.forEach((id, j) => {
    ids[i * n + j] = BigInt(id)
    mask[i * n + j] = 1n
  }))
  const dims = [rows.length, n]
  const output = await model.run({
    input_ids: new Tensor('int64', ids, dims),
    attention_mask: new Tensor('int64', mask, dims),
    token_type_ids: new Tensor('int64', new BigInt64Array(size), dims),
  })
  const tensor = output.last_hidden_state
  const data = tensor.data as Float32Array
  const width = tensor.dims[2]
  const vectors = rows.map((_, row) => {
    const start = row * n * width
    const vector = data.slice(start, start + width)
    const norm = Math.hypot(...vector) || 1
    return vector.map(x => x / norm)
  })
  tensor.dispose()
  return vectors
}
