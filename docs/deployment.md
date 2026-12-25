# 本机运行、手机使用与上线预算

核对日期为 2026 年 12 月 25 日。优先让用户用现有账号打开聊天。本版只提供本机运行和静态托管，不要求购买服务器。

## 选一条最短的路

| 目标 | 路线 | 费用和前置条件 |
|---|---|---|
| 先试平台 | [试连页](https://www.quicktestapp.com/#connect)，在自己的客户端中核对 | 不需要模型、开发者账号、域名或 API 费用。平台账号和联网仍由用户提供 |
| 批量添加 Telegram 联系人 | [导入联系人](telegram.md)。网页版和公开包可选官方导出的联系人 JSON。发行方已配置的电脑可扫码 | 无新增服务器。设备扫码需应用方申请 Telegram 应用凭据，连接器只在本机运行 |
| X 关注名单 | [本机存档](x.md)免费导入。桌面版可选择登录 | 存档不消耗 API。Upload-Post 实时读取每位约占 0.01 美元等值[套餐额度](https://docs.upload-post.com/guides/x-usage-limits)，快照可能过期。发行方可选直连按 X 计费，账号核对也会发起请求 |
| 本人分享与 iPhone 多闪 | [收件箱](duoshan.md)自动推荐待核对。Windows 支持试收已配对 iPhone 新提醒 | 本机推理和蓝牙本身无云端收费。电脑需保持运行，浏览器必须打开收件箱，个人空间空闲 15 分钟锁定 |
| 电脑本地长期用 | [下载包](https://github.com/rivermetstar/zhiyin-router/releases/latest)或按 [Agent 安装指引](../AGENTS.md)运行 | 零云租用费。程序在本机回环地址提供页面，关闭进程会停止本机接口。无需将电脑对公网开放 |
| 手机独立使用 | [网页版](https://www.quicktestapp.com/)添加到主屏幕。先联网打开「分享」并等离线资源缓存完成 | 静态文件需要 HTTPS 托管。域名负责寻址。使用现有站点的用户不用购买域名，个人数据与电脑端分开 |
| 自行运营一个网址 | Cloudflare Workers Static Assets，只发布 `dist/` | [静态请求目前免费且不限次数](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)。自有域名续费按注册商账单。启用其他付费资源另计 |

静态站点只提供前端与通用模型。首次打开「分享」通常会准备约 46.8 MiB 的未压缩离线资源，建议使用 Wi-Fi。浏览器报告省流量模式时跳过自动准备。直接打开存档、试连或收件箱时，可点「设置 → 缓存离线资源」，看到「离线资源已就绪」再断网。下载遇到网络问题只对失败的静态文件额外重试至多两次，不会重试账号操作。模型文件中最大约 22.9 MiB。以 1000 次完整首次加载估算，未压缩资源合计约 45.7 GiB，实际流量受压缩和缓存影响。浏览器可以回收离线缓存，离线时平台跳转和外部复核仍然需要网络。新版本发布后请关闭旧标签页和主屏幕窗口，再重新打开。

### Cloudflare

需要 Node.js、npm 和有目标站点权限的 Cloudflare 账号。先按[官方 CLI 指引](https://developers.cloudflare.com/workers/)登录。首次测试在没有自定义域名时先获得 workers.dev 地址。只在已确认要使用的空闲主机名上绑定自有域名，避免替换已有站点。

```sh
npm ci
npm test
npm run build
npx --no-install cf deploy dist
# 若要绑定自己的空闲子域名，在已核实 DNS 和权限后部署到该主机名
ZHIYIN_DOMAIN=router.example.com npx --no-install cf deploy dist
```

部署配置见 [cloudflare.config.ts](../cloudflare.config.ts)。生产站点只绑定 www.quicktestapp.com。根域名不在部署范围内。发布后检查主页、/#connect、/#telegram、manifest、sw.js、模型文件、响应头、无网重载、虚拟确认及平台跳转。不要在构建环境中设置浏览器可见的模型密钥。回滚可在新目录检出上一版正式标签，构建后重新发布同一静态站点，确认旧数据能够读取。不要清理用户浏览器资料。

首页在 [公开响应头配置](../public/_headers)中声明 `public, no-transform, max-age=0, must-revalidate`，防止托管平台给 HTML 注入额外脚本。参见 [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/get-started/)。浏览器另以 CSP 限制脚本与连接。响应头变化会更新离线资源版本。升级时如仍看到旧页面，请关闭该站点的所有标签及主屏幕应用，再联网打开，不要清除个人资料。

部署后在本次构建目录运行 `npm run check:site`，检查生产首页与 Service Worker 的公开响应、缓存策略和实际字节。默认检查 `www.quicktestapp.com`，其他站点可用 `ZHIYIN_SITE=https://router.example.com/ npm run check:site`。检查只发送公开 GET 请求。此命令针对提供同等响应头的静态部署。桌面安装包请以对应发布标签和校验文件为准。

[Vercel Hobby](https://vercel.com/docs/plans/hobby) 可作个人原型的静态托管备选，构建命令 `npm run build`，输出目录 `dist`，注意流量、使用条款和资源大小。[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) 可承载公开的静态项目演示，子目录构建时设置 `ZHIYIN_BASE=/zhiyin-router/`。其他托管商需逐项核对 [安全头](../public/_headers) 和缓存策略，无法保持同等保护时仅用虚拟资料。这两条备选路径未部署。

## 模型与成本

- 默认用浏览器中的中文 BGE、MobileNet、兴趣模型和规则。没有每次匹配的 API 账单。对设备资源紧张或模型加载失败的情况保留本机规则。
- 可在设置中按链接取得 [Qwen3 0.6B 的指定量化文件](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/tree/50968a4468ef4233ed78cd7c3de230dd1d61a56b)，选中 Q4_K_M 文件并通过校验后在本机排序。额外约 397 MB 文件和推理内存，推荐电脑使用。模型权重不在发行包内。
- 桌面端可选 DeepSeek。仅通过本机进程环境 `DEEPSEEK_API_KEY` 或当前用户主目录 `.config/zhiyin/deepseek.key` 读取。后者应仅当前用户可读。在推荐页检查将送出的文字和匿名兴趣，逐次同意。公网静态站点不会读取电脑上的密钥。按[官方价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)，假定 deepseek-flash 每次 700 输入、200 输出 token、缓存全部未命中，1000 次复核约 1.50 元至 3.00 元，取决于时段与实际 token 数。模型复核收费与社交平台 API 费用分别计算。
- ChatGPT 可使用手动复核。复制前须核对内容，回填的 JSON 会做结构与候选范围校验。尚未接入订阅登录。[官方说明](https://developers.openai.com/siwc/quickstart)将套餐用量资格与参与应用挂钩，[DevKit](https://github.com/openai/sign-in-with-chatgpt-devkit) 另有非商业许可。后续评估独立本机集成、应用注册、用户撤销及系统凭据存储。请勿导出浏览器登录令牌。

## 手机上的发布方式

- iPhone 用 Safari 的分享菜单[添加到主屏幕](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/27/ios/27)。Android 可在 Chrome 菜单安装网页应用。支持 [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) 的已安装浏览器可接收分享。若系统列表里找不到知音路由，可手动粘贴或选择文件。网页通过系统分享原文件时，需再次选择聊天。
- 若需要 iOS 原生分享扩展，再制作有独立本机功能的 iOS 客户端，支持 Keychain、Share Extension、加密存储和删除。用 TestFlight 小范围测试，再通过 App Store Connect 提交。遵循[审核指南 4.2](https://developer.apple.com/app-store/review/guidelines/)对功能的要求。[Apple Developer Program](https://developer.apple.com/programs/) 每年 99 美元或对应本地价格。
- 若需要 Android 商店发行，补齐分享接收、离线存储、应用签名、隐私声明和数据安全表，先做封闭测试。[Google Play 开发者注册](https://support.google.com/googleplay/android-developer/answer/6112435)一次性 25 美元。对 2023 年 11 月 13 日后创建的个人账号，[上生产的封闭测试要求](https://support.google.com/googleplay/android-developer/answer/14151465)包括至少 12 名测试者连续加入 14 天，并提交生产访问申请。当前版本尚未提交任何应用商店。

## 顺序与验收

1. 先收集自愿参加者在真实 Telegram、X 与 WhatsApp 客户端中的试连结果。记录设备、客户端版本、是否进入指定聊天、是否保留完整草稿、退出是否无发送。只收结论，先不采集账号、正文或截图。任何误发先暂停相关入口。
2. 在应用方正式登记后，由自愿试用者核对 Telegram 设备登录、联系人返回、会话退出和撤权。先用 X 个人存档导入，确实需要名字时再单独核对用户 OAuth 和第三方额度。单独评估 X Chat 连接应用。分开测试用户授权、撤权、草稿、限额及真实回执。需要长期进程、公共密钥托管或回调服务的功能另立项目，继续保留免配置版。
3. 多闪先做本人手机试用，逐项记录 BLE 订阅、通知可见性、断开和清空，仅记录测试结论。验证前不推广自动接收。抖音优先官方分享 SDK，微信随后。WhatsApp 保留点击聊天，商务接入须重新核实地区、业务角色和接收者同意。短信、邮件只扩展用户确认的草稿。
4. 用自愿标注的合成或去标识化评价样本校准前三名、拒绝与误推率。用户明确认可的交流质量优先。真正的后台分发必须另经平台许可、联系人明确授权和可撤销的频控验证。
