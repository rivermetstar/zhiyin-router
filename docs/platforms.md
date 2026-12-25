# 平台接入可行性与验证记录

核对日为 2026 年 12 月 25 日。先在[免开发者配置的试连页](https://www.quicktestapp.com/#connect)操作，或本地启动后打开 [127.0.0.1 的试连页](http://127.0.0.1:4280/#connect)。真实聊天一律由用户最后点发送。这里的“打开”表示已发起跳转，平台可能要求登录、在客户端解锁、加入联系人或先获得对方许可。

## 第一次试用

| 平台 | 不填收件人 | 已指定朋友 | 备用办法 |
|---|---|---|---|
| Telegram | 从会话列表里选择「收藏夹 / Saved Messages」，看到草稿即可关闭 | 填 @用户名、t.me 个人链接或带 + 的国际号码，尝试进入会话并预填 | 权限或客户端不支持时复制，手动粘贴。找不到号码时改用用户名或留空选人 |
| X | 复制草稿，打开 X 私信收件箱 | 已有聊天时优先粘贴 X 网页版的一对一会话网址。数字 ID 尝试打开私信。@用户名或主页链接只进入个人主页 | 点主页的信封，再粘贴。会话关闭或没有信封时停止。无需建立公开帖子 |
| WhatsApp | 从联系人列表中选择自己 | 带国家码的国际号码或 wa.me 号码链接，尝试打开相应聊天并预填 | 复制后手动粘贴。号码必须已注册，核对姓名并确认对方同意 |
| 抖音、微信 | 在加密联系人里添加账号备注 | 复制草稿，用户在官方客户端中核对对象 | 设备支持系统分享时可另行选择应用和会话 |

试连页不自动读取或持久化账号。用户主动填写后，可以另行点「把这个账号加入我的联系人」，解锁或创建加密空间，补充姓名、兴趣和许可后保存。隐私模式或清除网站数据可能丢失资料。安装后外链仍需要网络和相应客户端。

「选号码」在支持 [Contact Picker API](https://developer.chrome.com/docs/capabilities/web-apis/contact-picker) 的安全顶层窗口按次请求一位联系人的电话。没有该接口时可以手工粘贴，或选择一张 1 MiB 以内的 .vcf 名片。用 [ical.js](https://github.com/kewisch/ical.js) 在本机解析，只把电话放进选择框，不访问名片中的网址。用户手动确认国家码和号码，页面不判断对方是否注册或授权。不会向模型提供名片。

## 实测证据和边界

| 检查 | 结果 | 还不能据此判断的事 |
|---|---|---|
| 生产域名入口 | 两个浏览器内核加载试连页均为 HTTP 200。进入分享页前没有下载模型 | 无法据此判断用户是否已登录第三方 |
| Telegram 公开入口 | 在独立浏览器操作选人和公开的 BotFather 入口，读取官方网页给出的 tg 协议链接，两种均保存了带中文、表情和符号的测试文字。仅测试跳转，未启动机器人或发送 | 未核实个人账号会话内最终显示。只读频道实际会丢弃预填文字 |
| Telegram 联系人 | [导入页](https://www.quicktestapp.com/#telegram)可在本机解析 Desktop 联系人 JSON。桌面版通过 mtcute 连到 Telegram Test DC 2，获取二维码并在内存验证识别、到期更新和取消。未授权读取被拒绝 | 公共测试号码返回 PHONE_CODE_INVALID。[TDLib 维护者说明](https://github.com/tdlib/td/issues/3370)曾停用此类账号。扫码后读取与退出用替身验证，未接入生产用户 |
| X 关注 | 合成 ZIP、数字 ID、真实 OAuth 入口和模拟回调分别验证。在本机用合成响应验证授权范围、批量读取、额度不足即停以及取消时清理 | 用户还需在桌面授权窗口完成自己的登录。无法保证特定账号的额度、关注数量或身份完整性 |
| iPhone 多闪 | Windows 本机完成蓝牙适配器检查、虚拟通知分片重组和未知应用过滤。浏览器测试用虚拟设备替代手机 | 仍需本人配对与新通知来验证手机型号、客户端和系统预览设置 |
| X 公开入口 | 已验证复制文字，导航仅到 X 官方路径。WebKit 收件箱请求为 HTTP 200，匿名自动化 Chromium 为 403 | HTTP 200 未证实会话可用。用户状态、地区、客户端版本与收件权限均有影响 |
| X 官方 SDK | 通过 Chat XDK 0.8.4 在本机以虚拟身份构造 connected-app 一对一会话、签名和加密请求体。可运行 `npm run check:xdk` 复查 | 没有 OAuth 用户授权，没有向 X 提交密钥或消息。不能证明私信已送达 |
| WhatsApp 公开入口 | 无收件人的 wa.me 跳转到 api.whatsapp.com。中文、换行、加号、井号和 & 均可保留。两个内核都观察到表情损坏，含表情时已改为复制粘贴。指定号码使用合成号码拦截测试 | 未向生产号码发消息，也未读取任何通讯录 |
| 浏览器端到端 | 覆盖从试连到设置加密联系人、实际模型匹配、确认和拦截目标网址，以及复制失败、暂停和系统分享取消 | 浏览器模拟环境无法代替已登录的实体手机。回执及反馈由用户补记 |

若试连无法唤起应用，先点复制，切换到官方客户端手动选择会话。本人检查时不要向陌生人发测试消息。链接的查询参数可能留在设备历史、目标平台和网络服务的日志中。敏感内容禁用正文预填。关闭预填可只打开入口，号码或用户名仍然是目标网址的一部分。系统分享会交出原文件，可能含 EXIF 位置。页面只能观察系统面板的调用结果，[不同系统完成回调的时机不同](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)。

## 平台能力矩阵

下面区分本版能力与另行申请后可能获得的官方权限。普通用户不需要开发者账号。个人深链不要求知音路由付 API 费用，实际流量、账号功能及平台自身资费另计。

| 平台 | 联系人和历史 | 指定对象、草稿、发送 | 状态和反馈 | 成本、频率、权限 |
|---|---|---|---|---|
| Telegram | [本机批量导入](telegram.md)支持 Desktop 导出的联系人 JSON。已配置的桌面包支持设备扫码后确认调用 [contacts.getContacts](https://core.telegram.org/method/contacts.getContacts)。不调用 [messages.getHistory](https://core.telegram.org/method/messages.getHistory) | 使用[用户名及号码深链](https://core.telegram.org/api/links#public-username-links)与[分享入口](https://core.telegram.org/widgets/share)。已登录的 MTProto 用户客户端另有 [saveDraft](https://core.telegram.org/method/messages.saveDraft) 和 [sendMessage](https://core.telegram.org/method/messages.sendMessage) | 深链无回执。完整用户客户端可处理 [updates](https://core.telegram.org/api/updates)。机器人可收到发给它的更新 | 用户客户端需要[自己的应用凭证](https://core.telegram.org/api/obtaining_api_id)。遵循 FLOOD_WAIT。普通 Bot 同一聊天约 1 条/秒、群组 20 条/分、免费广播约 30 条/秒，详见[官方 FAQ](https://core.telegram.org/bots/faq) |
| X | [X 文件与登录导入](x.md)支持存档 ZIP、关注名单、Upload-Post 临时连接与可选发行方 OAuth。也接受用户名、会话网址和数字 ID。授权后可查[关注列表](https://docs.x.com/x-api/users/get-following)，关注关系只作候选身份。用户可下载[个人存档](https://help.x.com/en/managing-your-account/accessing-your-x-data)，历史内容实际覆盖以导出包为准 | [官方数字 ID 私信入口](https://business.x.com/zh-cn/help/campaign-editing-and-optimization/public-to-private-conversation)和用户粘贴的现有会话网址。正文用剪贴板。API 发送走 [X Chat](https://docs.x.com/xchat/getting-started) | 外链没有回执。授权后评估[聊天事件](https://docs.x.com/xchat/real-time-events)和事件历史。收到、已读、回复和交流质量分别建模 | 读取关注列表上限示例为每用户及每应用 300 次/15 分钟。聊天请求列表每用户 75 次/15 分钟，其他接口各有[限额](https://docs.x.com/x-api/fundamentals/rate-limits)。价格见下 |
| WhatsApp | 用户填国际号。个人版可[逐个导出聊天](https://faq.whatsapp.com/1180414079177245/)。商业平台只处理获准的商业互动，无通用个人好友、个人历史读取路径 | 使用[点击聊天](https://faq.whatsapp.com/5913398998672934)，支持指定号码或留空选人。商业平台使用获准的业务号码与模板 | 个人外链无回执。Cloud API 可订阅[消息和状态 Webhook](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview) | [商业平台按送达、市场和类别计费](https://business.whatsapp.com/products/platform-pricing)。服务窗口内的服务消息免费。每商业号默认 80 条/秒，符合条件可升至 1000，另受质量、用户对和模板限制，见[吞吐说明](https://developers.facebook.com/documentation/business-messaging/whatsapp/throughput) |
| 多闪个人号 | 未找到个人号联系人或历史私信的公开官方接口 | [Windows 桌面接收器](duoshan.md)仅对已配对 iPhone 新通知做本地摘要，不发送 | ANCS 可能缺少预览，提醒不代表读回执或完整私信 | 无云服务或 API 调用费用。需个人授权系统通知，默认停用 |
| 抖音 | 本版只作备注。应用只能使用审批作用域内的标识。小程序与企业号互动不能推导出个人好友、全量聊天权限 | 先复制或系统选人。后续可申请[分享给好友或群的移动 SDK](https://developer.open-douyin.com/docs/resource/zh-CN/dop/ability/opensdk/share/video-create-bind)。[主动私信](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/open-capacity/operation/private-account/private-message)面向绑定企业机构号的小程序和已授权用户 | 授权能力内有消息、已读与授权变动等事件。分享回调无法承诺个人会话内的收件和阅读 | 按主动私信文档，持续触达授权下每人每天 1 次、每次 1–3 条、每日最多 5000 名已授权用户。开放资格和费用按应用后台核定 |
| 微信 | 本版只作备注。开放平台登录标识与普通微信通讯录不同。未找到可授权读取个人全量会话的公开官方接口 | 提供复制或系统选人。后续用 [OpenSDK 会话分享](https://developers.weixin.qq.com/doc/oplatform/Mobile_App/Share_and_Favorites/Android.html) 或 [JS-SDK 配置分享卡片](https://developers.weixin.qq.com/doc/service/guide/h5/jssdk.html)，好友由用户选择 | 个人发送及已读不可验证。[微信客服](https://developer.work.weixin.qq.com/document/path/94677)另有客服会话接口 | 客服在用户发消息后 48 小时内可回 5 条，用户再发后可重新回复。不能套用在个人聊天。接入与认证费用以相应主体和应用后台为准 |

### Telegram 的个人身份和机器人

[网页登录范围](https://core.telegram.org/bots/telegram-login#available-scopes)不包括通讯录。知音路由在电脑上复用 [mtcute](https://github.com/mtcute/mtcute) 的用户客户端和[登录二维码协议](https://core.telegram.org/api/qr-login)。应用方需先登记自己的应用。用户扫码相当于登录一个新设备。程序在二次确认后仅读取本人的联系人，立即请求退出，登录态不落盘。公开包不附凭证，所有版本均能导入 [Desktop 联系人文件](https://telegram.org/blog/export-and-more)。同一来源重复导入跳过已知身份，若用户 ID 冲突则保留原资料。

选人页利用现有 [Telegram 分享入口](https://core.telegram.org/api/links#share-links)。官方将 url 描述为要分享的链接。纯文字作为单一可编辑内容放进这个参数属于客户端兼容行为。项目已核对 [iOS 解析](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cfdfcbf10ed5d98d5f07914797e7c19f/submodules/UrlHandling/Sources/UrlHandling.swift#L543-L558)、[iOS 填入输入框](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cfdfcbf10ed5d98d5f07914797e7c19f/submodules/TelegramUI/Sources/OpenResolvedUrl.swift#L675-L702)及 [Android 参数处理](https://github.com/TelegramMessenger/Telegram-Android/blob/4a0740dc2a41e53bbb563eee9dafdcf3999bb8d7/TMessagesProj/src/main/java/org/telegram/ui/LaunchActivity.java#L2144-L2161)。[桌面客户端](https://github.com/telegramdesktop/tdesktop/blob/ee5819bf3913f9e61cb4135c07bb37f58798711e/Telegram/SourceFiles/core/local_url_handlers.cpp#L335-L360)会拒绝以 @ 开头的选人链接，[Android](https://github.com/TelegramMessenger/Telegram-Android/blob/4a0740dc2a41e53bbb563eee9dafdcf3999bb8d7/TMessagesProj/src/main/java/org/telegram/ui/LaunchActivity.java#L2901-L2903)会在这类消息前加空格。为减少触发机器人查询的风险，这类正文只提供复制，由用户粘贴前检查。源码与公开入口验证不能证明个人手机中的最终结果。

[Bot API](https://core.telegram.org/bots)的普通机器人需用户先发消息或加群，机器人身份与用户本人不同。新增的特定邀请、来宾或商务能力也需相应上下文授权。当前场景最短的路是用户已有的 Telegram 客户端。若后续做个人草稿同步，可复用 [TDLib](https://github.com/tdlib/td) 或 [mtcute](https://github.com/mtcute/mtcute)，优先用[隔离的 Test DC](https://core.telegram.org/api/auth#test-accounts)验证，绝不发布示例测试凭证。

[Telegram API 条款](https://core.telegram.org/api/terms)及[内容许可](https://telegram.org/tos/content-licensing)对来自平台的数据用于 AI 开发、评测和部署有严格限制。可能的例外要求有关用户分别、知情、明确、持续同意并限于指定上下文。导出文件本身不构成这种许可。本版只把用户自己写的兴趣与问题用于匹配，账号只用于跳转。请勿把他人的聊天原文当作个人标签或输入。

### X 关注和聊天授权分离

[关注导入](x.md)优先读官方存档。登录读取使用独立账号核对和二次同意。第三方服务目前没有在 MCP 授权页提供仅关注列表的细粒度授权，用户必须在登录前了解范围。[套餐额度和快照](https://docs.upload-post.com/guides/x-usage-limits)独立于直连 X 的开发者计价。导入结果不会赋予任何收信、发信或推荐权限。

### X 的私信为什么单独处理

X 支持机器人，但个人账号代发需要独立的用户授权。[自动化规则](https://help.x.com/en/rules-and-policies/x-automation)要求接收者明确表达意愿并提供方便的退出方式。仅有关注或可私信状态不充分。已有社交发帖连接也不等于持有聊天权限。

[旧 DM 迁移指南](https://docs.x.com/xchat/migrate-from-legacy-dms)列出 2026 年 12 月 31 日的切换期限。自 2027 年 1 月 1 日起，符合条件且双方具备密钥的一对一会话转到 X Chat。新开发按[OAuth 2.0 PKCE](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code)、[官方 Chat XDK](https://github.com/xdevplatform/chat-xdk)和[连接应用模式](https://docs.x.com/xchat/chat-xdk/connected-apps)评估。需要开发者应用、应用所有者安全保管的密钥、用户的 dm.read、dm.write、tweet.read、users.read 等权限以及相应的会话密钥。不要向用户索取聊天 PIN 或私钥，不给已有密钥的账号重新注册密钥。第三方连接应用先限非自身的一对一场景。用自己的 X 账号给自己发 DM 无法验证这条路线。

[X 价格表](https://docs.x.com/x-api/getting-started/pricing)列出的关注关系和 DM 事件读取为每资源 0.010 美元，DM 交互创建为每请求 0.015 美元，chat.received 事件 0.010 美元，chat.sent 事件不计费。只用于估算相应计费项。新聊天端点、用户和公钥查询、实际去重和账户额度应以开发者控制台为准。正式接入前设置预算上限。不要为了查看未读状态而打开单个陌生请求，因为该操作可能改变投递状态。

### 多闪和抖音企业消息

[抖音 Webhook 列表](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/webhooks/event-list)将 IM 事件与企业号授权绑定。个人版使用 [Apple 通知中心服务](https://developer.apple.com/library/archive/documentation/CoreBluetooth/Reference/AppleNotificationCenterServiceSpecification/Specification/Specification.html)给本人整理多闪可见提醒，先核对应用标识再请求内容。iPhone 端网页仅支持手动输入。不会调用企业号接口替个人发送，也不会用通知训练关系档案。

### WhatsApp 对 AI 的限制

兼容性实测中，wa.me 会把部分表情替换成 U+FFFD。直接给 api.whatsapp.com 传入原编码时，URL 保持完整，但网页预览也可能损坏。这是本次匿名请求的观测结果。为避免改写，含表情的文案不进入跳转网址。已填号码时只打开对应聊天，未填号码时可以复制并切到客户端，或使用系统分享。

普通用户从本机生成文字，自己点击官方链接并决定是否发送，是目前摩擦最小的路径。不要用个人号模拟机器人、非官方协议或网页批量发送。[个人服务条款](https://www.whatsapp.com/legal/terms-of-service)限制未经许可的自动行为和群发。点击聊天不提供好友名单或后台发送能力。

[2026 年 3 月的 Business Solution 条款](https://www.whatsapp.com/legal/business-solution-terms/)对以提供 AI 技术为主要功能的服务有限制，列有欧洲经济区和巴西号码相关的例外。用于具体业务的辅助功能需单独判断，商业数据的模型用途另受限制。[欧盟委员会临时措施](https://ec.europa.eu/commission/presscorner/detail/en/ip_26_1276)也影响欧洲市场。9 月 23 日起的 [WhatsApp Business Platform 条款](https://www.whatsapp.com/legal/WhatsApp-Terms-for-WhatsApp-Business-Platform?lang=en)引用 [Meta 平台条款](https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform)。后者在本次公开访问中未能完整核验。不能据旧条款断言全球统一禁用或放开 AI。商业上线前应按目标号码地区、当时适用协议与产品角色向平台复核。

[商业消息政策](https://business.whatsapp.com/policy)要求事先获得联系许可并尊重退订。用户最后发消息后的 24 小时客服窗口外需获批模板，自动客服还应能顺畅转人工。因知音路由主要面向个人朋友，本版不申请商业代发，不连接 WhatsApp Web 会话。
