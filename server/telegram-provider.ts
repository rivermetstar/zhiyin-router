import { readFile } from 'node:fs/promises'
import { MemoryStorage, NodePlatform, TcpTransport } from '@mtcute/node'
import { NodeCryptoProvider } from '@mtcute/node/utils.js'
import { BaseTelegramClient } from '@mtcute/core/client.js'
import { signInQr, getContacts, logOut } from '@mtcute/core/methods.js'
import { initSync, getWasmUrl } from '@mtcute/wasm'
import qrCode from 'qrcode-generator'
import type { TelegramCredentials, TelegramPort } from './telegram.ts'

// Only the desktop package includes this adapter. Both WASM files are adjacent
// to the standalone bundle, so no npm installation or online loader is needed.
class LocalProvider extends NodeCryptoProvider {
  override async initialize() {
    initSync(await readFile(getWasmUrl()))
  }
}

function qrImage(loginUrl: string) {
  if (!/^tg:\/\/login\?token=[\w=-]{10,512}$/.test(loginUrl)) throw Error('QR')
  const qr = qrCode(0, 'M')
  qr.addData(loginUrl, 'Byte')
  qr.make()
  return qr.createDataURL(6, 24)
}

// testMode is only set by the isolated integration test, never by HTTP input.
export function createTelegramPort(credentials: TelegramCredentials, testMode = false): TelegramPort {
  const client = new BaseTelegramClient({
    apiId: credentials.apiId, apiHash: credentials.apiHash, testMode, updates: false,
    storage: new MemoryStorage(), crypto: new LocalProvider(),
    platform: new NodePlatform(), transport: new TcpTransport(), logLevel: 0,
    initConnectionOptions: { deviceModel: 'Zhiyin Router', appVersion: '0.2.0' },
  })
  client.onError.add(() => { /* No user data, URLs or MTProto errors in logs. */ })
  let selfId: number | undefined
  return {
    async login(signal, update) {
      const config = await client.call({ _: 'help.getConfig' }, { abortSignal: signal })
      if (Boolean(config.testMode) !== testMode) throw Error('DC')
      const self = await signInQr(client, {
        abortSignal: signal,
        onUrlUpdated(url, expires) {
          update({ phase: 'qr', image: qrImage(url), expires: expires.getTime() })
        },
        onQrScanned() { update({ phase: 'scanned' }) },
      })
      selfId = self.id
      if (self.raw.bot || self.raw.deleted) throw Error('ACCOUNT')
      const suffix = self.raw.phone?.replace(/\D/g, '').slice(-4)
      return suffix ? '手机号尾号 ' + suffix : '账号 ID 尾号 ' + String(self.id).slice(-4)
    },
    async contacts() {
      if (!selfId) throw Error('LOGIN_REQUIRED')
      const contacts = await getContacts(client)
      return contacts.flatMap(({ raw }) => {
        if (raw.id === selfId || raw.self || raw.bot || raw.deleted) return []
        return [{
          user_id: String(raw.id), first_name: raw.firstName, last_name: raw.lastName,
          username: raw.username, phone_number: raw.phone,
        }]
      })
    },
    async logout() { await logOut(client) },
    async destroy() { await client.destroy() },
  }
}
