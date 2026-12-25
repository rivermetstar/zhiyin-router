# 平台和开源项目的长期追踪

目标是更可靠地打开用户指定的私聊，减少用户配置和误发。优先看能否复用客户端现有登录、能否预填草稿、权限是否可撤、会不会把联系人或正文交给第三方。网站本身不采集联系人资料做跟踪。

## 手工检查流程

仓库里的 [sources.mjs](../scripts/sources.mjs) 是一个只读检查工具。使用 Node.js，无需平台开发者账号。按需执行，没有常驻服务、定时任务和外发通知。建议大版本发布前、平台宣布迁移时或收到试连失败报告时检查，平稳期可每月复核一次。

```sh
npm run check:sources
# 查看 .source-check/latest.json，逐项核对变动与访问失败
npm run check:sources -- --accept
```

脚本检查 16 个官方页面和 11 个 GitHub 项目，过滤无关导航和脚本，记录相关字段指纹或仓库的归档状态、默认分支、最近推送及许可。每次保存本机时间快照和最新报告。`--accept` 会重新获取并更新成功来源的基线，失败项保留上次基线。报告目录不提交。单一页面访问失败会显式标记，全部失败以非零码退出。指纹变化不代表能力开通，没有变化也不能排除地区差异或登录后的新条款。

2026 年 12 月 25 日核对了 33 项，其中 32 项可自动读取，X 自动化规则页对检查脚本返回 403，另行核对[公开规则](https://help.x.com/en/rules-and-policies/x-automation)。涉及法律和地域的限制始终以正式协议、平台控制台和平台书面回复为准。商业条款引用的登录后文件需由拥有权限的人单独复核。

## 复用优先级

| 项目或能力 | 当前采用方式 | 下一次值得变更的信号 |
|---|---|---|
| [系统号码选择器](https://developer.chrome.com/docs/capabilities/web-apis/contact-picker)、[ical.js](https://github.com/kewisch/ical.js) | 支持时只请求选择一人电话，其他设备按需解析单张名片 | 新浏览器支持、权限收紧或解析格式变化时复核。禁止自动扫描通讯录 |
| [Telegram 链接](https://core.telegram.org/api/links)、[libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js) | 用客户端现成入口和号码规范化，已集成 | 受支持的新草稿参数、可识别的会话类型或号码规则变化 |
| [TDLib](https://github.com/tdlib/td)、[mtcute](https://github.com/mtcute/mtcute) | 后者已集成到桌面版的临时扫码导入 | 跟踪协议层、扫码失败、两步验证、退出行为和发行许可。升级时同步核验独立 WASM 源码与许可 |
| [Telegram Desktop](https://github.com/telegramdesktop/tdesktop)、[通讯录接口](https://core.telegram.org/method/contacts.getContacts)、[网页登录](https://core.telegram.org/bots/telegram-login)、[扫码协议](https://core.telegram.org/api/qr-login) | 对照官方导出源码读取 contacts.list，忽略常聊名单。跟踪应用登记和 API 条款 | 导出字段变动、开放更小范围授权或网页端正式提供通讯录能力时重新验证 |
| [grammY](https://github.com/grammyjs/grammY)、[GramJS](https://github.com/gram-js/gramjs) | 前者用于用户主动发起的独立 Bot 试验。后者本次核验为已归档，不新增依赖 | Bot API 主动授权及来宾模式扩大适用范围。归档库只读作参考 |
| [官方 X Chat XDK](https://github.com/xdevplatform/chat-xdk) | 开发依赖和离线一对一夹具。生产界面走 X 客户端 | 旧 DM 迁移、新授权类型、官方收件人链接、已登录设备确认机制、价格或密钥变更 |
| [WhatsApp API Examples](https://github.com/fbsamples/whatsapp-api-examples) | 官方商务样例只读参考。个人分享用 wa.me | 商务角色获准、有明确同意和合适地区、撤销和回执均验证后再试 |
| [抖音移动分享](https://developer.open-douyin.com/docs/resource/zh-CN/dop/ability/opensdk/share/video-create-bind)、[微信移动分享](https://developers.weixin.qq.com/doc/oplatform/Mobile_App/Share_and_Favorites/Android.html) | 官方接口优先。现阶段用系统分享或复制 | 普通个人号可申请的指定好友草稿能力或正式移动客户端上线 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime)、[wllama](https://github.com/ngxson/wllama) | 已复用 WebAssembly 推理 | 同一测试集上中文推荐提升、内存或冷启动显著下降，且仍可离线 |
| [Sign in with ChatGPT DevKit](https://github.com/openai/sign-in-with-chatgpt-devkit) | 手动移交提示词，不嵌入 SDK | 资格和许可可用、系统密钥库可用、端侧用户授权可撤销 |

## 从新消息到真实功能

1. 记录发布日期、原文链接、适用账号类型、地区、价格、权限、给谁发送、如何撤销、旧版停用日。优先核实官方变更记录和 GitHub 仓库上游来源。
2. 先排除越权读取、模拟个人账号登录、绕过风控、依赖批量群发、不可撤销或许可证不兼容的方案。缺审核资格的能力只写入候选清单。
3. 剩余方案按用户少做几步、目标定位可靠度、接入成本、维护状态和隐私代价各评 0–2 分。8 分以上优先验证，5–7 分等真实需求，低于 5 分搁置。分数不能代替许可。
4. 单独适配器使用合成输入验证，涵盖失效链接、同名账号、取消、撤权、停发及回退。通过后才邀请自愿参与者核对已登录客户端。真实发送需独立授权。记录到[平台矩阵](platforms.md)，区分已验证、文档声称、无法确认。
5. 发生停用、异常重定向、错误收件人或收紧授权时，先关闭相关跳转并保留手动复制，再重新评估。
