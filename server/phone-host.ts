// Windows/WSL bridge for the built-in .NET Framework and OS Bluetooth API.
// All filenames and compiler flags are local constants, never HTTP parameters.
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const win = process.platform === 'win32'
const windows = win ? process.env.SystemRoot || 'C:\\Windows' : '/mnt/c/Windows'
const framework = join(windows, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
const supported = (win || existsSync('/usr/bin/wslpath')) && existsSync(framework)
const source = fileURLToPath(new URL('../desktop/PhonePreview.cs', import.meta.url))
const fail = () => Error('windows')
export type Paired = { id: string; name: string }
export type BridgeEvent = { kind: 'duoshan'; title: string; text: string } |
  { kind: 'listening' | 'disconnected' | 'unavailable' }
export type PhoneHost = {
  supported: boolean
  check(): Promise<boolean>
  list(): Promise<Paired[]>
  open(device: Paired, event: (value: BridgeEvent) => void): Promise<() => void>
  stop(): Promise<void>
}

function execute(cmd: string, args: string[], ms = 20000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { timeout: ms, maxBuffer: 128 * 1024, windowsHide: true, encoding: 'utf8' },
      (err, output) => err ? reject(fail()) : resolve(output.trim()))
    child.stdin?.end()
  })
}
async function windowsPath(path: string) {
  return win ? path : await execute('/usr/bin/wslpath', ['-w', path])
}
async function compile(dir: string) {
  const target = join(dir, 'PhonePreview.exe')
  const metadata = await windowsPath(join(windows, 'System32/WinMetadata'))
  const refs = ['System.Runtime', 'System.Runtime.InteropServices.WindowsRuntime', 'System.Threading.Tasks',
    'System.Web.Extensions', 'System.Collections', 'System.Windows.Forms']
  await execute(framework, ['-nologo', '-utf8output', '-codepage:65001', '-target:exe', '-optimize+', '-warnaserror+',
    '-out:' + await windowsPath(target), ...refs.map(n => '-r:' + n + '.dll'),
    ...['Foundation', 'Devices', 'Storage', 'Networking', 'System'].map(n => '-r:' + metadata + '\\Windows.' + n + '.winmd'),
    await windowsPath(source)])
  if (!win) await chmod(target, 0o700)
  const probe = JSON.parse(await execute(target, ['--self-test']))
  if (probe.kind !== 'tested' || probe.uiThread !== true || probe.fragments < 10) throw fail()
  return target
}

export function windowsHost(): PhoneHost {
  let scratch: string | undefined
  let compiled: Promise<string> | undefined
  let terminate: (() => void) | undefined
  const get = () => {
    if (!supported) throw fail()
    return compiled ??= (async () => {
      scratch ??= await mkdtemp(join(tmpdir(), 'zhiyin-phone-'))
      return compile(scratch)
    })().catch(() => { compiled = undefined; throw fail() })
  }
  return {
    supported,
    async check() {
      const probe = JSON.parse(await execute(await get(), ['--check']))
      return probe.kind === 'adapter' && probe.available === true
    },
    async list() {
      const result = JSON.parse(await execute(await get(), ['--list']))
      if (result.kind !== 'paired' || !Array.isArray(result.devices)) throw fail()
      return result.devices.filter((x: Paired) => typeof x.id === 'string' && !/[\n\r]/.test(x.id) && x.id.length <= 1024 &&
        typeof x.name === 'string' && x.name.trim() && x.name.length <= 60).slice(0, 64)
    },
    async open(device, event) {
      const exe = await get()
      if (terminate || !device.id || /[\r\n]/.test(device.id)) throw fail()
      const child = spawn(exe, ['--listen'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
      const lines = createInterface({ input: child.stdout })
      let closed = false
      let killer: ReturnType<typeof setTimeout> | undefined
      function close() {
        if (closed) return
        closed = true
        lines.close()
        if (terminate === close) terminate = undefined
        child.stdin.end('stop\n')
        if (child.exitCode == null) {
          killer = setTimeout(() => child.kill(), 1800)
          killer.unref()
        }
      }
      function ended() {
        if (!closed) { close(); event({ kind: 'disconnected' }) }
      }
      terminate = close
      child.once('error', ended)
      child.stdin.once('error', ended)
      child.once('close', () => { ended(); clearTimeout(killer) })
      lines.on('line', data => {
        if (closed || data.length > 3000) return
        try {
          const value = JSON.parse(data)
          if (['listening', 'disconnected', 'unavailable'].includes(value?.kind)) event({ kind: value.kind })
          if (value?.kind === 'duoshan' && typeof value.title === 'string' && typeof value.text === 'string') {
            event({ kind: 'duoshan', title: value.title, text: value.text })
          }
        } catch { ended() }
      })
      // Device identifiers are never command-line arguments or web response data.
      child.stdin.write(device.id + '\nduoshan-only\n')
      return close
    },
    async stop() {
      terminate?.()
      await compiled?.catch(() => {})
      if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 6, retryDelay: 160 }).catch(() => {})
      scratch = undefined
      compiled = undefined
    },
  }
}
