let worker: Worker | undefined
let serial = 0
type Pending = { resolve: (x: unknown) => void; reject: (e: Error) => void; timer: number }
const pending = new Map<number, Pending>()

export function clearModels() {
  worker?.terminate()
  worker = undefined
  for (const task of pending.values()) {
    clearTimeout(task.timer)
    task.reject(new Error('模型已关闭'))
  }
  pending.clear()
}
function rpc<T>(payload: { texts: string[] } | { frames: Float32Array[] }, timeout: number) {
  return new Promise<T>((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        const task = pending.get(data.id)
        if (!task) return
        clearTimeout(task.timer)
        pending.delete(data.id)
        if (data.error) task.reject(new Error(data.error))
        else task.resolve(data.result)
      }
      worker.onerror = clearModels
    }
    const id = ++serial
    const timer = window.setTimeout(() => {
      pending.delete(id)
      reject(new Error('模型加载超时'))
    }, timeout)
    pending.set(id, { resolve: x => resolve(x as T), reject, timer })
    worker.postMessage({ id, ...payload })
  })
}
export const embedTexts = (texts: string[]) => rpc<Float32Array[]>({ texts }, 6500)
export const warmUp = () => rpc<Float32Array[]>({ texts: [] }, 90_000).catch(() => undefined)
export const labelFrames = (frames: Float32Array[]) => rpc<string[]>({ frames }, 25_000)
