import { useLayoutEffect, useRef, useState } from 'react'

// A pending clipboard permission prompt must not navigate after cancellation,
// editing, target changes, locking, or pausing. Never read the system clipboard.
export function useDraftCopy(text: string, context: string, disabled: boolean) {
  const box = useRef<HTMLTextAreaElement>(null)
  const generation = useRef(0)
  const [status, set] = useState<'idle' | 'copying' | 'copied' | 'manual' | 'continue'>('idle')
  useLayoutEffect(() => {
    set('idle')
    return () => { generation.current++ }
  }, [text, context, disabled])
  const waiting = status === 'copying'
  const ready = status === 'copied' || status === 'continue' || status === 'manual'
  const copied = status === 'copied' || status === 'continue'
  const note = status === 'manual' ? '请长按选中的草稿手动复制，再点打开按钮。' :
    status === 'continue' ? '已复制草稿。请再点一次打开按钮。' : copied ? '已复制草稿' : ''
  async function copy(thenOpen = false) {
    if (disabled || waiting || !text.trim()) return false
    const id = ++generation.current
    set('copying')
    try {
      await navigator.clipboard.writeText(text.trim())
      if (id !== generation.current) return false
      if (thenOpen && navigator.userActivation && !navigator.userActivation.isActive) {
        set('continue')
        return false
      }
      set('copied')
      return true
    } catch {
      if (id !== generation.current) return false
      box.current?.focus()
      box.current?.select()
      set('manual')
      return false
    }
  }
  return { box, waiting, ready, copied, note, status, copy }
}
