import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { deepseek } from '../server/review.ts'
import { createState, ideas } from '../src/data/demo.ts'
import { rank } from '../src/core/rank.ts'
import { analyze } from '../src/core/analyze.ts'
import { reviewInput, applyReview } from '../src/core/cloud.ts'

if (!process.argv.includes('--allow-paid-demo')) {
  console.log('未请求外部服务。仅在同意发送虚拟示例并承担一次模型费用时传入 --allow-paid-demo。')
  process.exit(0)
}
const key = process.env.DEEPSEEK_API_KEY || (await readFile(homedir() + '/.config/zhiyin/deepseek.key', 'utf8')).trim()
const s = createState()
const input = await analyze({ text: ideas[0][0] }, s.salt)
const result = await rank(input, s)
const res = await deepseek(reviewInput(result,s), key)
const checked = applyReview(result,s,res,'DeepSeek')
console.log(checked.review, checked.matches.map(m => [m.contactId, m.reason, m.draft]))
