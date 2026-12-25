# Agent 本机安装指引

适用请求为“下载部署知音路由到这台电脑”。普通用户无需申请任何平台开发者账号。不要把本机安装扩展成公网发布、账号连接或消息发送。

## 安装和运行

1. 检查当前操作系统、CPU、是否有 Node.js 和已在运行的本机实例。优先使用用户已有安装位置。新安装可放在用户目录下的 `zhiyin-router-版本号`，不要覆盖其他文件。无需管理员权限。
2. 从 [GitHub 官方 releases/latest 接口](https://api.github.com/repos/rivermetstar/zhiyin-router/releases/latest) 获取稳定版，确认仓库、版本、非草稿、非预发布。只下载同一 release 的 `SHA256SUMS.txt` 和匹配的 ZIP。Windows x64 选 `zhiyin-router-windows-x64.zip`。其余系统选 `zhiyin-router-desktop.zip`，要求 Node.js 22.18 及以上，推荐 24 LTS。若本机缺少运行时，可在授权范围内用该系统的软件包管理器或 [Node.js 官方二进制包](https://nodejs.org/en/download)安装到用户目录。
3. 在新建临时目录验收。严格按文件名取出 64 位十六进制校验值，用 `Get-FileHash -Algorithm SHA256`、`sha256sum` 或 `shasum -a 256` 校验。若发布页提供 digest，一并比对。校验不一致则停止使用该包。拒绝绝对路径、越界路径和符号链接，完整解压。根目录应含 `zhiyin-router/scripts/serve.mjs`、`dist/index.html`、`package.json` 和启动脚本。核对 package 版本与标签。
4. 从解压出的 `zhiyin-router` 目录启动。Windows x64 版用 `runtime\node.exe scripts\serve.mjs --open`，通用版用 `node scripts/serve.mjs --open`。没有图形环境可省略 `--open`。不要公开监听、设置端口转发或安装自启动服务。保留用户可以关闭的进程和启动入口。默认地址为 [本机 4280](http://127.0.0.1:4280/)。如果此地址已有相同产品，先验证已有实例。若被其他服务占用，给新进程设置可用的 `ZHIYIN_PORT`，记录新地址。同一用户应一直使用相同地址和端口。
5. 用 HTTP GET 核对首页标题“知音路由”、模型文件及 `/api/status` 中的 `local` 为真。浏览器可用时在独立临时配置里打开首页，确认“虚拟联系人”，点第一条例子和“匹配知音”，能看到推荐、理由和草稿。关闭草稿即可。也可打开 `/#connect` 验证三个渠道可见。不要选择用户真实联系人、访问第三方账号、读取本机凭据、粘贴真实内容、开启外部复核或发送消息。
6. 向用户报告版本、本机链接、安装目录、实际验证结果，以及重启和停止方式。重新启动可用 `start.cmd`、`sh start.command` 或上述 node 命令，Ctrl+C 停止。网页数据留在用户的浏览器中。不能连接时报告缺少的具体条件。

## 用户需要导入 Telegram 联系人时

安装完成后可打开本机 [Telegram 导入页](http://127.0.0.1:4280/#telegram)，自定义端口时改为实际端口。用「用示例预览」检查名单可筛选，不要替用户扫码或选择私人文件。无需配置开发者密钥即可让用户自行导入 Telegram Desktop 的联系人 JSON。已配置的版本另有设备扫码入口，权限和操作详见 [Telegram 指南](docs/telegram.md)。普通安装不运行发行方配置程序。

## 用户需要 X 或多闪时

通过 [X 存档导入](http://127.0.0.1:4280/#x-file) 的示例预览验证去重。不需要开发者账号。真实存档由本人选择，使用说明见 [X 关注](docs/x.md)。[登录导入](http://127.0.0.1:4280/#x) 需要用户核对授权和额度，普通安装不发起第三方授权，不读关注关系。

[我的分享](http://127.0.0.1:4280/#inbox) 可试收一条示例，[多闪提醒](http://127.0.0.1:4280/#duoshan) 可用虚拟消息演示。只检查 Windows 接收器和本机蓝牙能力可运行 `runtime\node.exe scripts\check-phone.mjs` 或 `node scripts/check-phone.mjs`。不要代替用户列出设备、配对、读取通知或开启长期监听。相关权限见[多闪指南](docs/duoshan.md)。

## 从源码安装或修改

预编译版本尚未发布或系统不兼容时，优先使用正式标签的源码。仅有主分支时记录确切提交。将 [仓库](https://github.com/rivermetstar/zhiyin-router) 克隆到新目录，依次运行 `npm ci`、`npm test`、`npm run build` 和 `node scripts/serve.mjs --open`。模型随库提供并在构建中校验。需要浏览器回归时参阅[测试指南](docs/testing.md)。源码只在修改后才需重新构建，不需要发起 GitHub 登录、连接云服务或录入密钥。
