# 知音路由

给一句想法找愿意聊的人。先在设备上看推荐、理由和草稿，再选一位朋友，在自己的聊天应用里确认发送。

[打开网页版](https://www.quicktestapp.com/) · [导入 Telegram 联系人](https://www.quicktestapp.com/#telegram) · [先试 Telegram、X 和 WhatsApp](https://www.quicktestapp.com/#connect) · [下载桌面版](https://github.com/rivermetstar/zhiyin-router/releases/latest)

**手机直接用浏览器打开。无需注册知音路由、申请开发者账号、填写 API 密钥或自备服务器。** 打开聊天需要相应平台的普通账号。试连页只加载界面，进入分享页后才准备本地模型。

## 从 X 导入全部关注

- 打开 [X 本地文件](http://127.0.0.1:4280/#x-file) 或 [网页版文件入口](https://www.quicktestapp.com/#x-file)，选择 [X 官方存档](https://x.com/settings/download_your_data) ZIP。只提取关注名单，也可直接选择 `data/following.js`。无需付费接口。通常只有数字 ID，联系人详情可跳到 X 核对身份。
- 解锁个人空间，核对重复和冲突项后选择「加密暂存名单，稍后导入」或确认导入。每批最多 10,000 位，导入后默认停用。可以加密导出所选名单，带到自己的手机上。
- [桌面版登录导入](http://127.0.0.1:4280/#x)可用 Upload-Post 读取名字和用户名。授权覆盖发布能力，程序只核对账号并读取你确认的关注名单，消耗套餐额度。也可由发行方选配 X 直连。详见[导入、费用与撤权](docs/x.md)。

## 让收件箱先替自己整理

[我的分享](http://127.0.0.1:4280/#inbox)接收你输入或主动粘贴的内容，自动匹配后放在当前窗口等你核对。iPhone 也能把公开内容通过快捷指令交给网页版。没有合适的人就不分发。

[多闪提醒](http://127.0.0.1:4280/#duoshan)可先用虚拟通知试收。Windows 桌面版支持尝试从已配对的 iPhone 接收多闪新通知。默认关闭，先核对设备，再单独授权。只在内存整理给自己看，不转发、不读取历史聊天。该功能依赖手机实际提供的蓝牙通知，仍需真机验证。[配对和停止说明](docs/duoshan.md)

## 批量导入 Telegram

- [用示例预览](https://www.quicktestapp.com/#telegram)，可以试选、搜索和查看去重结果，不会保存到自己的名册。
- 电脑上的 Telegram Desktop 进入「设置 → 高级 → 导出 Telegram 数据」。只选「联系人列表」和「机器可读 JSON」。在导入页解锁本机个人空间，选择 `result.json`，核对并加密保存。手机也能选这个文件。
- 在「联系人」中为一组新朋友设置兴趣和联系权限。默认全部停用，每次实际发送仍由你在 Telegram 内确认。
- 已配置的桌面版可临时扫码登录，核对账号并确认后读取联系人，然后请求退出。扫码会授权完整的用户设备会话。需要发行方登记自己的 Telegram 应用并在本机配置一次。公开下载包不含凭据，网页版只支持文件导入。详见[扫码范围、设置与撤销](docs/telegram.md)。

## 一分钟试用

1. 打开「平台」，保留测试文字，先把收件人留空。Telegram 可以选收藏夹，WhatsApp 可以选自己。X 会复制后打开私信。看到文字或会话就能退出，不必真的发送。
2. 打开「分享」，点一条示例，再点「匹配知音」。默认使用虚拟联系人，可改写草稿、切换渠道和模拟发送。也可以拒绝，或在「记录」中模拟对方的反馈。
3. 愿意试用真实联系人时，在「平台」填入对方主动提供的账号，点「把这个账号加入我的联系人」。创建本机口令，填姓名、兴趣和许可。只有用户明确启用的真实联系人能参与匹配。

| 渠道 | 能打开哪里 | 文字如何过去 |
|---|---|---|
| Telegram | @用户名、t.me 链接、国际号码，或打开选人页 | 允许写入时尝试预填。也可以复制粘贴 |
| X | 已有的一对一会话网址、私信收件箱，或通过 @用户名打开主页 | 点「复制并打开」，核实对象后粘贴。主页要再点信封。数字 ID 跳转受平台限制 |
| WhatsApp | 国际号码、wa.me 号码链接，或打开选人页 | 普通文字尝试预填。含表情时复制原文再粘贴，避免链接丢字。号码须已注册 |
| 抖音、微信 | 自行选择聊天 | 复制，或在支持的设备上调出系统分享 |

不知道用户名时，在 Telegram 或 WhatsApp 试连页点「选号码」。支持的手机可从系统选择一人的电话，其他设备可选一张 .vcf 名片。核对完整号码后点选填入。没有国际区号时由你补全。不会批量读取通讯录，也不会自动保存或打开聊天。

切回后可重新复制草稿，点「没发，重试」恢复编辑，或补记实际结果。知音路由看不到登录状态、会话内容或送达回执。真实自动发送未启用。详见[接入实测与平台规则](docs/platforms.md)。

## 让自己的 Agent 安装

把这句话发给能访问本机的 Agent。

> 请从 https://github.com/rivermetstar/zhiyin-router 按 AGENTS.md 下载并校验适合本机的稳定版，在本机启动知音路由，用虚拟联系人验证，不导入真实账号也不发送。

| 设备 | 操作 |
|---|---|
| iPhone、iPad | 用 Safari 打开网页版，从分享菜单添加到主屏幕 |
| Android | 用 Chrome 打开网页版，选择安装或添加到主屏幕。兼容设备可从其他应用的分享菜单传入内容 |
| Windows x64 | 下载[便携版](https://github.com/rivermetstar/zhiyin-router/releases/latest/download/zhiyin-router-windows-x64.zip)，完整解压后双击 `start.cmd`。附 Node.js 运行时 |
| macOS、Linux 及其他有 Node.js 的电脑 | 下载[通用版](https://github.com/rivermetstar/zhiyin-router/releases/latest/download/zhiyin-router-desktop.zip)，解压后在目录运行 `sh start.command` 或 `node scripts/serve.mjs --open`。推荐 Node.js 24 LTS |

[下载校验和](https://github.com/rivermetstar/zhiyin-router/releases/latest/download/SHA256SUMS.txt)。本机地址为 [127.0.0.1:4280](http://127.0.0.1:4280/)，只监听本机。退出时按 Ctrl+C。请保持使用同一浏览器、地址和端口。桌面版与公网版各自保存本机资料。

## 怎样推荐

- 先排除未授权、明确无兴趣、重复和超频对象。再用中文向量、具体想讨论的问题、分享意图、形式、深度和关系线索评分。最多三人，没有合适的人可以留空。分数是相对适合度。
- 默认半自动。仅推荐模式可只看人和理由。授权自动只在虚拟联系人中演练，有主题、渠道、时间和次数限制。更多细节见[架构与接口](docs/architecture.md)。
- 网址不自动抓取。短链接和视频链接可补写标题。图片或视频在浏览器识别少量可编辑线索。预填链接只带文字，原文件要在聊天里添加，或另选系统分享。
- 默认不用外部模型。电脑可选用本机 Qwen3、逐次授权的 DeepSeek，或手动将筛选后的提示交给 ChatGPT。详见[模型与部署](docs/deployment.md)。

## 隐私

个人资料存在浏览器内的加密空间。刷新或空闲 15 分钟后重新解锁。口令无法找回，清理网站数据可能丢失资料。虚拟空间用于演练，请勿用来存放真实资料。文件导入支持[自定义名册](public/contacts.example.json)和 [Telegram 联系人 JSON](docs/telegram.md)。不导入聊天记录。操作记录不保存消息正文、原文件、登录二维码或联系人号码。

跳转时目标平台会收到相应账号，开启预填时正文还会进入网址。网址可能留在历史里。敏感内容会要求核对并关闭预填，自动检测可能漏掉隐私，使用前仍应自己检查。剪贴板和系统分享的内容由设备管理。点击暂停只阻止本空间后续分发，已打开的聊天不会被撤回。

## 从源码运行

使用 Node.js 22.18 或以上和 npm。模型和分词器已随源码附带，构建时校验 SHA-256。只缺失时向固定来源下载。

```sh
git clone https://github.com/rivermetstar/zhiyin-router.git
cd zhiyin-router
npm ci
npm test
npm run build
node scripts/serve.mjs --open
```

开发时可用 `npm run dev`。浏览器测试见[测试指南](docs/testing.md)，也可读[界面规范](docs/design.md)、[平台与开源项目追踪](docs/tracking.md)及[上线成本与路线](docs/deployment.md)。

自有代码采用 [MIT](LICENSE) 许可。模型、字体、图像及第三方组件见[许可清单](THIRD_PARTY.md)。
