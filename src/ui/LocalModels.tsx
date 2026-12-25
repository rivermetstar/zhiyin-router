import { useEffect, useRef, useState } from 'react'
import { ChevronRight, CircleCheck, Download, LoaderCircle } from 'lucide-react'
import type { LocalJudge } from '../models/qwen.ts'

const source = 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf'

export function useLocalJudge() {
  const active = useRef<LocalJudge | undefined>(undefined)
  const pending = useRef<AbortController | undefined>(undefined)
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const reset = () => {
    pending.current?.abort()
    pending.current = undefined
    active.current?.release()
    active.current = undefined
    setLoading(false)
    setStatus('')
  }
  useEffect(() => () => { pending.current?.abort(); active.current?.release() }, [])
  const load = async (file: File) => {
    reset()
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setStatus('正在校验并载入模型…')
    try {
      const { loadJudge } = await import('../models/qwen.ts')
      const judge = await loadJudge(file, controller.signal)
      if (controller.signal.aborted) { judge.release(); return }
      active.current = judge
      setStatus('本次已启用 Qwen3，锁定或刷新后卸载。')
    } catch (e) {
      if (!controller.signal.aborted) setStatus((e as Error).message?.includes('文件大小')
        ? (e as Error).message : '模型载入失败。请在内存充足的电脑上联网再试。')
    } finally { if (!controller.signal.aborted) setLoading(false) }
  }
  return { active, load, loading, reset, status }
}

export function prepareOffline() {
  return navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
}

function OfflineStatus() {
  const [label, setLabel] = useState('检查离线资源…')
  const [canStart, setCanStart] = useState(false)
  const [starting, setStarting] = useState(false)
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) { setLabel('当前环境未启用离线安装'); return }
    let alive = true
    const update = async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration()
        if (!alive) return
        setCanStart(!reg?.waiting && !reg?.active && !reg?.installing)
        setLabel(reg?.waiting ? '关闭所有知音路由页面后即可更新' :
          reg?.installing ? '正在缓存离线资源，请保持联网' :
            navigator.serviceWorker.controller ? '离线资源已就绪' :
              reg?.active ? '刷新页面后可离线使用' : '尚未缓存离线资源，建议使用 Wi-Fi')
      } catch { if (alive) { setCanStart(false); setLabel('无法检查离线资源') } }
    }
    void update()
    const timer = setInterval(update, 3500)
    navigator.serviceWorker.addEventListener('controllerchange', update)
    return () => { alive = false; clearInterval(timer); navigator.serviceWorker.removeEventListener('controllerchange', update) }
  }, [])
  return <>
    <small role="status" className="offline-info">{starting ? '正在准备离线资源…' : label}</small>
    {canStart && <button className="link-btn" disabled={starting} onClick={async () => {
      setStarting(true)
      try {
        await prepareOffline()
        setLabel('正在缓存离线资源，请保持联网')
        setCanStart(false)
      } catch { setLabel('请检查网络和浏览器存储权限后重试') }
      finally { setStarting(false) }
    }}><Download/>缓存离线资源（约 47 MiB）</button>}
  </>
}

export function LocalModels({ judge }: { judge: ReturnType<typeof useLocalJudge> }) {
  const input = useRef<HTMLInputElement>(null)
  const { active, status, loading, reset, load } = judge
  return <>
    <OfflineStatus/>
    <details className="model-picker" open={!!status || undefined}>
      <summary>本机大模型复核 <small>{active.current ? '已开启' : '选用'}</small><ChevronRight/></summary>
      <p className="note">电脑可选用 Qwen3 0.6B 辅助排序。两人以上且无敏感提示时运行，文件留在电脑上。首次启用需联网加载运行组件。</p>
      {!active.current && !loading && <a className="link-btn" href={source} target="_blank" rel="noopener noreferrer"><Download/>下载指定模型（约 397 MB）</a>}
      {status && <p role="status" className="note with-icon">{loading ? <LoaderCircle className="spin"/> : active.current && <CircleCheck/>}{status}</p>}
      <input aria-label="本地 Qwen 模型" ref={input} type="file" accept=".gguf" hidden onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void load(file)
      }}/>
      <button className="secondary wide" onClick={() => loading || active.current ? reset() : input.current?.click()}>
        {loading ? '取消加载' : active.current ? '卸载本机大模型' : '选择 .gguf 文件'}
      </button>
    </details>
  </>
}
