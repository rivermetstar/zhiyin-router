import { hash } from '../core/analyze.ts'
import type { Media } from '../core/types.ts'
import { labelFrames } from './client.ts'

function frame(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 224
  const ctx = canvas.getContext('2d')!
  const dim = Math.min(width, height)
  ctx.drawImage(source, (width - dim) / 2, (height - dim) / 2, dim, dim, 0, 0, 224, 224)
  const data = ctx.getImageData(0, 0, 224, 224).data
  const n = 224 * 224
  const values = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    values[i] = (data[i * 4] / 255 - 0.485) / 0.229
    values[i + n] = (data[i * 4 + 1] / 255 - 0.456) / 0.224
    values[i + 2 * n] = (data[i * 4 + 2] / 255 - 0.406) / 0.225
  }
  return values
}
function waitFor(video: HTMLVideoElement, name: string) {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('读取视频帧超时')), 6500)
    video.addEventListener(name, () => { clearTimeout(timeout); resolve() }, { once: true })
    video.onerror = () => { clearTimeout(timeout); reject(Error('无法读取此视频，请尝试 MP4 或 WebM')) }
  })
}
async function frames(url: string, type: string) {
  if (type === '图片') {
    const image = new Image()
    image.src = url
    await image.decode()
    return [frame(image, image.naturalWidth, image.naturalHeight)]
  }
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    const loaded = waitFor(video, 'loadeddata')
    video.src = url
    await loaded
    if (!Number.isFinite(video.duration)) throw Error('无法读取视频长度')
    const result = []
    for (const where of [0.15, 0.5, 0.85]) {
      const ready = waitFor(video, 'seeked')
      video.currentTime = video.duration * where
      await ready
      result.push(frame(video, video.videoWidth, video.videoHeight))
    }
    return result
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}
export async function readMedia(file: File): Promise<Media> {
  if (!/^(image\/(jpeg|png|webp|gif|avif)|video\/(mp4|webm|quicktime))$/.test(file.type)) throw Error('支持常见图片、MP4 或 WebM 格式')
  if (file.size > 40 * 1024 * 1024) throw Error('为保护手机内存，请选择 40 MB 以内的文件')
  const type = file.type.startsWith('image') ? '图片' : '视频'
  const url = URL.createObjectURL(file)
  try {
    const [digest, tags] = await Promise.all([
      file.arrayBuffer().then(hash), frames(url, type).then(labelFrames).catch(() => []),
    ])
    return { url, file, type, tags, digest }
  } catch {
    URL.revokeObjectURL(url)
    throw Error('无法读取媒体，请重新选择')
  }
}
