# 从 Telegram 导入联系人

[打开导入页](https://www.quicktestapp.com/#telegram) · [下载桌面版](https://github.com/rivermetstar/zhiyin-router/releases/latest) · [已在本机启动时直接打开](http://127.0.0.1:4280/#telegram)

普通用户可以先点「用示例预览」，不需要账号或文件。示例使用虚构联系人，不写入个人空间。导入自己的名册时，先创建或解锁本机个人空间。

| 使用环境 | 可以怎么做 |
|---|---|
| 手机或电脑打开网页版 | 选 Telegram Desktop 导出的联系人文件。无需申请开发者账号 |
| 直接下载的公开桌面包 | 同样支持文件导入。包里没有发行方的应用凭证 |
| 发行方已配置的本机桌面版 | 用已登录的 Telegram 手机客户端扫码。核对本人账号，确认读取，预览名单，再决定是否加密保存 |

## 不用密钥的文件导入

1. 在电脑的 [Telegram Desktop](https://desktop.telegram.org/) 中登录。进入「设置 → 高级 → 导出 Telegram 数据」。只选「联系人列表」（Contacts list），格式选「机器可读 JSON」。若客户端要求额外确认或等待，请按官方提示操作。
2. 打开知音路由「联系人 → 导入 → 从 Telegram 批量导入」，选择导出目录里的 `result.json`。手机可在本机文件选择器中选择同一个文件。跨设备传输时保护好这份明文文件，使用后自行清理。
3. 核对姓名与账号，取消不想加入的人，也可以取消全选、搜索并选择一组。共同兴趣留空即可，只填写本人已知且获准使用的标签。勾选保存许可，点「确认导入」。
4. 新资料默认停用。可以在联系人页点「一起设置兴趣和联系权限」，选择一组刚导入的朋友，补充共同兴趣并明确同意联系。曾经编辑、合并或停用的人不参加批量启用。新朋友仍需逐次确认分享。
5. 输入内容查看推荐。核实收件人后，知音路由只尝试打开指定聊天并准备文字。真正发送需要你在 Telegram 内操作。

[Telegram 官方导出说明](https://telegram.org/blog/export-and-more)与[桌面客户端 JSON 写入实现](https://github.com/telegramdesktop/tdesktop/blob/ee5819bf3913f9e61cb4135c07bb37f58798711e/Telegram/SourceFiles/export/output/export_output_json.cpp#L2730-L2785)给出了来源和结构。只接受 `contacts.list`，每批最多 8 MiB 和 10,000 条。忽略常聊名单、日期、个人账号和权限字段。发现非空聊天列表或单个会话归档会拒绝整份文件。原始 JSON 仅在本机解析，不上传，不写入日志。

## 已配置版的扫码导入

1. 在自己的电脑上打开本机导入页。核对地址为 `http://127.0.0.1:4280/#telegram`，使用自定义端口时按本机实际端口核对。不要扫描来自消息、陌生网站或其他人电脑的登录码。
2. 解锁知音路由，阅读权限范围，再获取二维码。在手机 Telegram 的「设置 → 设备 → 连接桌面设备」中扫描。二维码会按平台给出的有效期刷新。不要转发或截图。
3. 核对电脑显示的账号尾号。只有点击「确认读取联系人并退出登录」后，应用才调用一次 [contacts.getContacts](https://core.telegram.org/method/contacts.getContacts)。不想读取就取消。开启两步验证且 Telegram 要求密码时，本版停止登录，请改用文件，不要关闭两步验证。
4. 连接器请求 [auth.logOut](https://core.telegram.org/method/auth.logOut) 并销毁本机临时客户端，随后显示预览。此时还没有把名单写入联系人库。若退出失败、断网、进程异常结束或有任何疑虑，到 Telegram「设置 → 设备」中检查和结束对应的 Zhiyin Router 会话。退出设备和删除已保存的本机联系人是两个独立操作。

**扫码授权的范围很大。** [Telegram 网页登录](https://core.telegram.org/bots/telegram-login#available-scopes)提供本人身份、资料、电话号码或机器人联系等权限，没有个人通讯录权限。机器人也不能取代用户账号读取通讯录。[扫码登录](https://core.telegram.org/api/qr-login)授权一个用户客户端设备，Telegram 没有为此提供仅限通讯录的细粒度授权。知音路由在代码层只做必要的登录、本人核对、联系人读取与退出，不请求历史，不提供发送接口。不应在不信任的设备上使用。

## 名单的边界

- 只取 Telegram 通讯录内的联系人。最近聊过的人、群成员、订阅的频道和机器人不会自动组成好友列表。手机系统通讯录不会被整本上传。
- 稳定用户 ID、规范化后的 Telegram 用户名和完整国际号码用于查重。仅同名不会合并。若现有账号关联了不同用户 ID，标为冲突并跳过。不会替换已有资料或恢复权限。每位新人只保存一条可用地址，优先使用用户名，其次使用国际号码。若两个来源均缺少可比对的共同标识，仍需要人核对。
- [数字 ID 不能作为普通聊天深链](https://core.telegram.org/api/links#id-links)。只有姓名和 ID 的联系人可以保存，需补充可用地址才能通过 Telegram 匹配。真实可达性取决于对方账号与隐私设置。
- 本机口令与 Telegram 无关。保存位置是当前浏览器当前来源的加密空间。公开网页和桌面版数据相互独立。删浏览器数据或忘记本机口令将无法恢复。电脑导入不会在手机自动出现。
- [Telegram API 条款](https://core.telegram.org/api/terms)与[内容许可](https://telegram.org/tos/content-licensing)限制平台数据用于 AI。程序不从姓名、号码、用户名、常聊名单或聊天内容推断兴趣。匹配只使用用户独立填写的兴趣、问题等资料。不要把导出文件、二维码、密钥、账号密码或他人的聊天原文交给 AI 或放入代码仓库。

## 应用发行方的一次性配置

仅当需要启用扫码登录时阅读本节。发行方须按 [Telegram 官方要求](https://core.telegram.org/api/obtaining_api_id)为自己的应用登记 API ID 和 API Hash，确认符合适用的平台条款。不得借用其他应用的标识，也不能把官方测试标识用于公开用户。仅有域名或 Bot Token 无法开启此功能。

在受管理的桌面安装目录下，用交互终端运行对应命令。输入应用凭据时不会回显。不要在命令参数中粘贴任何凭据。

| 环境 | 本机命令 |
|---|---|
| Windows x64 便携版 | `.\runtime\node.exe .\scripts\configure-telegram.mjs` |
| 其他已装 Node 的电脑 | `node scripts/configure-telegram.mjs` |

程序以仅新建方式写入当前用户主目录下的 `.config/zhiyin/telegram.json`。它是应用配置明文，需保护操作系统账号、文件权限和备份。Unix 权限为 0600，所有者或权限不符会拒绝使用。Windows 以用户目录访问控制为准。移除配置并结束进程即可关闭该入口。发行方也可由密钥管理器只向本机进程注入 `ZHIYIN_TG_API_ID` 与 `ZHIYIN_TG_API_HASH`。刷新导入页即可核对是否出现扫码选项。正式包与网页均不包含应用凭证和登录会话。

一个应用注册可以服务多个用户。当前无中心服务器，配置作用在该本机运行环境。独立下载的其他电脑不会继承发行方的私有配置。若向其他用户开放扫码，应先解决合规的发行方配置分发和支持问题。不要将密钥硬编码到开源仓库、公开网页、通用 ZIP 或构建日志中。

本地连接器复用 [mtcute](https://github.com/mtcute/mtcute)，使用内存存储和基础客户端，不启动历史更新同步。二维码由 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 在本机生成。会话最多等 120 秒扫码，确认窗口最多 45 秒。关闭页面时请求取消，服务端另有超时回收。服务仅监听回环地址，任何有权限控制此设备或此浏览器的人仍可能在解锁期间看到数据。
