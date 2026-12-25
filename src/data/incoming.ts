export function receiveShare(onInput: (text: string, file?: File) => void, failed: () => void) {
  const take = () => {
    const id = new URLSearchParams(location.hash.slice(1)).get('incoming')
    if (!id) return
    history.replaceState(null, '', location.pathname)
    const worker = navigator.serviceWorker?.controller
    if (!worker) { failed(); return }
    const { port1, port2 } = new MessageChannel()
    const timer = setTimeout(() => { port1.close(); failed() }, 5000)
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      port1.close()
      if (data && typeof data.text === 'string') onInput(data.text, data.file)
      else failed()
    }
    worker.postMessage({ incoming: id }, [port2])
  }
  take()
  window.addEventListener('hashchange', take)
  return () => window.removeEventListener('hashchange', take)
}
