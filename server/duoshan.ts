import { randomUUID } from 'node:crypto'
import { json } from './review.ts'
import { windowsHost, type Paired, type PhoneHost } from './phone-host.ts'
import { addNotice, notice, type Notice } from '../src/core/notifications.ts'

type Session = {
  id: string; phase: 'select' | 'connecting' | 'listening' | 'failed'; error?: string
  devices: Paired[]; items: Notice[]; timer?: ReturnType<typeof setTimeout>; close?: () => void
}
const unavailable = '未连接到通知服务。请确认手机已配对，蓝牙和「共享系统通知」已打开。'
export function makePhoneService(host: PhoneHost = windowsHost(), enabled = process.env.ZHIYIN_TEST !== 'true', ttl = 85000) {
  let session: Session | undefined
  let probing = false
  let listing = false
  const windows = host.supported && enabled
  function clear(flow: Session) {
    const close = flow.close
    flow.close = undefined
    flow.items = []; flow.devices = []
    close?.()
  }
  function discard(flow: Session) {
    clearTimeout(flow.timer)
    if (session === flow) session = undefined
    clear(flow)
  }
  function renew(flow: Session) {
    clearTimeout(flow.timer)
    flow.timer = setTimeout(() => discard(flow), ttl)
    flow.timer.unref()
  }
  function failure(flow: Session, error: string) {
    if (session !== flow || flow.phase === 'failed') return
    flow.phase = 'failed'
    flow.error = error
    clear(flow)
    renew(flow)
  }
  async function endpoint(req: Request) {
    const path = new URL(req.url).pathname
    if (req.method === 'GET' && path === '/api/duoshan/status') return json({ windows })
    if (!windows) return json({ error: '此功能需要在 Windows 电脑上打开桌面版。' }, 503)
    if (req.method !== 'POST' || req.headers.get('x-zhiyin-action') !== 'phone-preview' ||
        !/^application\/json(?:;|$)/i.test(req.headers.get('content-type') ?? '') ||
        !/^\d{1,3}$/.test(req.headers.get('content-length') ?? '')) return json({ error: '请求被拒绝。' }, 403)
    let input
    try { input = await req.json() } catch { return json({ error: '请求格式错误。' }, 400) }
    if (path === '/api/duoshan/check') {
      if (probing) return json({ error: '检查进行中。' }, 409)
      probing = true
      try { return json({ available: await host.check() }) }
      catch { return json({ error: '本机接收器准备失败，请检查 Windows 蓝牙组件与 .NET Framework。' }, 503) }
      finally { probing = false }
    }
    if (path === '/api/duoshan/list') {
      if (input?.consent !== true) return json({ error: '需要你允许查看已配对设备。' }, 403)
      if (session || listing) return json({ error: '已有窗口在使用手机连接，请先断开。' }, 409)
      listing = true
      try {
        const devices = await host.list()
        if (!devices.length) return json({ error: '没有找到已配对的低功耗蓝牙设备。请先在 Windows 中配对 iPhone。' }, 404)
        const flow: Session = { id: randomUUID(), phase: 'select', devices, items: [] }
        session = flow
        renew(flow)
        return json({ id: flow.id, devices: devices.map((d, index) => ({ index, name: d.name })) })
      } catch { return json({ error: '未能列出已配对设备，请检查蓝牙权限。' }, 503) }
      finally { listing = false }
    }
    const flow = session
    if (!flow || flow.id !== input?.id) return json({ error: '本次连接已停止，请重新选择手机。' }, 410)
    if (path === '/api/duoshan/stop') { discard(flow); return json({ stopped: true }) }
    if (path === '/api/duoshan/open') {
      const index = input.index
      if (flow.phase !== 'select' || !Number.isInteger(index) || !flow.devices[index] ||
        input.consent !== true || input.source !== 'duoshan') return json({ error: '请核对设备和多闪通知权限。' }, 403)
      const device = flow.devices[index]
      flow.devices = []
      flow.phase = 'connecting'
      renew(flow)
      try {
        const close = await host.open(device, event => {
          if (session !== flow || flow.phase === 'failed') return
          if (event.kind === 'listening') flow.phase = 'listening'
          else if (event.kind === 'duoshan' && flow.phase === 'listening') {
            flow.items = addNotice(flow.items, notice(event.title, event.text))
          } else if (event.kind === 'unavailable') failure(flow, unavailable)
          else if (event.kind === 'disconnected') failure(flow, '蓝牙连接已中断，已清空预览。')
        })
        if (session !== flow || (flow as Session).phase === 'failed') close()
        else flow.close = close
        return json({ phase: flow.phase })
      } catch { discard(flow); return json({ error: unavailable }, 503) }
    }
    if (path === '/api/duoshan/poll' || path === '/api/duoshan/clear') {
      if (flow.phase === 'failed') {
        discard(flow)
        return json({ error: flow.error }, 503)
      }
      if (flow.phase === 'listening') renew(flow)
      flow.items = path.endsWith('/clear') ? [] : flow.items.filter(i => Date.now() - i.time < 15 * 60_000)
      return json({ phase: flow.phase, items: flow.items })
    }
    return json({ error: '未知操作。' }, 404)
  }
  return { endpoint, stop: async () => { if (session) discard(session); await host.stop() } }
}

export const phoneService = makePhoneService()
