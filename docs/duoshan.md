# 在自己的电脑试收 iPhone 多闪提醒

个人试用有两个独立入口。[我的分享](http://127.0.0.1:4280/#inbox)接收你主动交给助手的内容，生成待核对的推荐。[多闪提醒](http://127.0.0.1:4280/#duoshan)只整理别人发来的新通知，留给你自己看。两个入口都不能代你向真实联系人发送消息。

## 先试虚拟通知

1. 在电脑启动桌面版，打开「收件箱 → 多闪提醒」。
2. 点「用虚拟多闪消息试一下」。查看约时间、待回复、分享内容和已隐藏四种示例。不会列出设备或读取任何手机。
3. 切到「我的分享」确认没有多闪消息。回到「多闪提醒」，点「清空预览」。
4. 手机或没有蓝牙的电脑可在个人空间里展开「手动整理一条消息」，只粘贴获准处理的单条预览。

## 在 Windows 电脑上开始接收

准备自己的 Windows 电脑、支持低功耗蓝牙的适配器和一部已安装[多闪](https://apps.apple.com/cn/app/id1435602536)的 iPhone。Windows x64 便携版附运行时。蓝牙辅助程序使用本机 .NET Framework 与 Windows 元数据编译，无需在 iPhone 安装知音路由，也不需要公网服务器或平台开发者账号。

1. 点「仅检查本机蓝牙」。这一步编译并自测接收器，检查适配器是否支持低功耗蓝牙，不枚举或连接设备。
2. 确认 Windows 和 iPhone 已配对。可以通过系统蓝牙设置或[微软手机连接](https://support.microsoft.com/en-us/windows/apps/phonelink/phone-link-requirements-and-setup)完成配对，请在两端核对配对码。知音路由不需要你的短信或通讯录权限。
3. 在 iPhone 的「设置 → 通知 → 多闪」里确认通知中心可显示新提醒。在「设置 → 蓝牙 → 电脑名称旁的 ⓘ」查看“共享系统通知”。有些版本在连接时才提示。**iOS 给配对设备的通知权限可能覆盖其他应用**。请只授权自己信任、没有其他人在旁观看的电脑。保留适合自己的锁屏隐私设置。
4. 在桌面版点「打开个人空间并设置」，自行解锁。在明确允许后列出已配对设备名称。选择自己的 iPhone，核实设备后再勾选临时整理许可，点「开始接收多闪提醒」。不要选择不认识的设备。若 iPhone 询问是否允许共享系统通知，由本人决定。
5. 看到「正在接收多闪提醒」代表订阅已建立。保持电脑的收件箱页面打开。在「我的分享」标签内也能看见接收状态并停止。等一条正常到达、获准处理的非敏感通知，确认 iPhone 通知中心实际显示，并查看电脑是否出现相应分类。无需发送测试消息，也不要向外提供真实通知截图或设备名。
6. 点「停止并清空」。接收终止并清空当前预览。还可在 iPhone 关闭该电脑的“共享系统通知”。若不再使用，可在系统蓝牙设置中取消配对，其他依赖同一配对的功能也可能受影响。

## 接收边界与排查

| 现象 | 处理 |
|---|---|
| 页面只显示桌面版下载 | 公网网页、iPhone 和普通 Linux、macOS 浏览器不能订阅其他应用的 iPhone 通知。请在 Windows 本机地址打开已启动的新版桌面版。 |
| 检查失败 | 检查系统的蓝牙适配器、.NET Framework、Windows 元数据和本机程序执行策略。不要禁用安全保护。也可在便携包目录运行 `runtime\node.exe scripts\check-phone.mjs` 复核。 |
| 找不到手机 | 先在 Windows 端配对低功耗蓝牙设备。若只配到了音频设备，程序可能无法发现通知服务。选择步骤约 80 秒后失效，可重新列出。 |
| 无法订阅或刚连接就断开 | 检查距离、蓝牙开关和 iPhone 系统通知授权。iOS 不保证始终公开该服务或预览特征。必要时断开后重新选择。程序不会自动配对或循环重连。 |
| 订阅成功但没有预览 | 仅接收连接之后的新增事件。前台聊天、静音、专注模式、隐藏预览、应用分类变化及 iOS 限制都可能导致空缺。先核对手机本身是否显示了新通知。不要求关闭锁屏保护。 |
| 只看到已隐藏 | 预览缺失、疑似验证码、登录信息、金融信息或其他风险会隐藏内容。规则可能误判或遗漏，完整内容请回手机查看。 |
| 切页后内容消失 | 切换收件箱内的两个标签不会退出。离开收件箱、锁定、暂停分发、断开和页面关闭会停止并清空。连接丢失时本机服务约 85 秒没有心跳就释放。浏览器后台限速或电脑休眠后可能需要重新开启。 |

## 使用了什么能力

[抖音事件文档](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/webhooks/event-list)把 IM 回调限定在企业号场景。获准业务还受[私信接口](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/server/reach-marketing/instant-message/private-message/send-message)和业务授权范围限制。尚未找到支持多闪个人号全量读取联系人、历史聊天、回执或自动收发的公开官方接口。本功能没有登录抖音或多闪，不需要 Cookie，不操作其他客户端。

[Windows GATT 客户端](https://learn.microsoft.com/en-us/windows/uwp/devices-sensors/gatt-client)按[设备连接要求](https://learn.microsoft.com/en-us/uwp/api/windows.devices.bluetooth.bluetoothledevice.fromidasync)在界面线程调用设备选择，以便 Windows 按需提示授权。接收器连接 iPhone 的 [Apple 通知中心服务 ANCS](https://developer.apple.com/library/archive/documentation/CoreBluetooth/Reference/AppleNotificationCenterServiceSpecification/Specification/Specification.html)。参考[类别表与属性](https://developer.apple.com/library/archive/documentation/CoreBluetooth/Reference/AppleNotificationCenterServiceSpecification/Appendix/Appendix.html)，只处理新增且未标记为历史的其他、社交或娱乐通知。系统会先给出通知元数据。接收器先请求应用标识，仅当它精确匹配[多闪的应用标识](https://itunes.apple.com/lookup?id=1435602536&country=cn) `my.maya.iphone` 才请求该条的标题和预览，不读取其他应用正文。若应用更换标识，应先复核官方元数据，不放宽匹配。

本机程序不会启动应用、回复、删除或点击通知。原生层隐藏常见凭据信息，浏览器收到的是进一步过滤、截短和分类后的内容。不进入匹配模型、云端、联系人兴趣、历史日志或分享队列。最多显示近 15 分钟 30 条，同一人同一摘要 20 秒内去重。多闪自身的推荐和系统通知也可能被归类，不能把提醒当成可靠的会话记录或送达证明。

[接收器源码](../desktop/PhonePreview.cs)和[桌面服务](../server/duoshan.ts)支持虚拟测试。实测设备蓝牙能力与真实手机订阅分开验收。只有确认 iPhone 提示、收到新通知并验证停止后不再接收，才能认定该手机上的路线可用。

## 把自己的内容交给助手

在「我的分享」输入文字或粘贴带标题的链接，选择「加入队列」。也可以手动点击「粘贴并匹配」。页面不监听剪贴板。当前窗口最多暂存 12 条，自动推荐 0–3 人，点击「核对推荐」后仍需逐条确认。空名单、无匹配或暂停时不会分发。重复内容不重复排队。刷新、锁定和切换空间清空队列，只有明确点选的单条内容可以从虚拟空间带到个人空间重新匹配。

在 iPhone 上，私人内容优先在应用里手动粘贴。**只有公开文字和链接**适合使用下面的可选入口。

1. 在自己的 iPhone 浏览器进入知音路由的「收件箱 → 我的分享」，展开共享菜单说明，复制以 `#share=` 结尾的前缀。
2. 在「快捷指令」中设置从共享表单接收文本或 URL，选择[合适的输入类型](https://support.apple.com/guide/shortcuts/input-types-apd7644168e1/ios)。将输入转换为文字，使用「URL 编码」，把编码结果接在前缀后，再用「打开 URL」。不同 iOS 版本动作名称可能不同。
3. 用一条公开文字验证。打开后程序将清除地址中的原文，仅在当前窗口匹配。默认虚拟联系人，可点「用我的联系人匹配」再解锁。浏览器历史或快捷指令可能留存 URL。即便 [URL 片段](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment)通常不随 HTTP 请求发送，也不要在其中放入隐私、令牌或聊天内容。

手机和电脑保存在各自的浏览器空间。手机不会通过 127.0.0.1 访问电脑，也不会静默把自己的内容传到电脑。
