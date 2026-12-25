// Explicit integration check for the official test network. Do not use any
// production configuration or personal accounts, display tokens, or accept scans.
import { setTimeout as delay } from 'node:timers/promises'
import { makeTelegramService, parseCredentials } from '../server/telegram.ts'
import { createTelegramPort } from '../local-runtime/telegram.mjs'

const test = parseCredentials(process.env.ZHIYIN_TG_TEST_ID, process.env.ZHIYIN_TG_TEST_HASH)
if (!test) {
  console.error('缺少单独的测试应用配置。离线测试请运行 npm test。')
  process.exit(1)
}
const service = makeTelegramService(async () => test, async keys => createTelegramPort(keys, true))
const call = async (action, data) => {
  const body = JSON.stringify(data)
  return service.endpoint(new Request('http://127.0.0.1/api/telegram/' + action, {
    method: 'POST', body, headers: {
      'X-Zhiyin-Action': 'telegram-import', 'Content-Type': 'application/json',
      'Content-Length': String(Buffer.byteLength(body)),
    },
  }))
}
try {
  const { id } = await (await call('start', { consent: true })).json()
  if (!id) throw Error()
  const deadline = Date.now() + 35000
  let ready = false
  while (Date.now() < deadline) {
    await delay(500)
    const result = await (await call('poll', { id })).json()
    if (result.phase === 'waiting') continue
    ready = result.phase === 'qr' && result.expires > Date.now() &&
      result.image?.startsWith('data:image/gif;base64,')
    break
  }
  if (!ready || (await call('read', { id, consent: true })).status !== 403) throw Error()
  const closed = await call('cancel', { id })
  if (!closed.ok || (await closed.json()).checkDevices || (await call('poll', { id })).status !== 410) throw Error()
  console.log('Telegram Test DC 已签发临时二维码。未登录时读取被拒绝，取消后连接已失效。')
} catch {
  console.error('无法完成测试网络核验。未展示登录码，未尝试登录任何账号。')
  process.exitCode = 1
} finally { await service.stop() }
