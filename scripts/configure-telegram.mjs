import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { parseCredentials } from '../server/telegram.ts'

// Operator tool. Never prompt for any end-user password, PIN, code or session.
if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.length > 2) {
  console.error('仅在本机交互终端运行，无需传入命令行参数。')
  process.exit(1)
}
const silent = new Writable({ write(_chunk, _encoding, done) { done() } })
const rl = createInterface({ input: process.stdin, output: silent, terminal: true, historySize: 0 })
rl.on('SIGINT', () => { rl.close(); process.exit(130) })
async function ask(label) {
  process.stdout.write(label + '（输入隐藏） ')
  const answer = await rl.question('')
  process.stdout.write('\n')
  return answer.trim()
}
try {
  console.log('仅供应用发行方配置自己的 Telegram 应用。普通用户可直接导入联系人文件。')
  console.log('只填写应用 API ID 和 API Hash。不要输入手机号、验证码或密码。')
  const credentials = parseCredentials(await ask('API ID'), await ask('API Hash'))
  if (!credentials) {
    console.error('格式有误，未保存。')
    process.exitCode = 1
  } else {
    const dir = join(homedir(), '.config', 'zhiyin')
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await writeFile(join(dir, 'telegram.json'), JSON.stringify(credentials), { flag: 'wx', mode: 0o600 })
    console.log('配置已保存到本机用户目录。重新打开本机「从 Telegram 导入」页面即可。')
  }
} catch (e) {
  console.error(e.code === 'EEXIST' ? '已存在本机配置，未覆盖。' : '未能保存配置。请检查用户目录的写入权限。')
  process.exitCode = 1
} finally { rl.close() }
