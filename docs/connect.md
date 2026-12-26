# 接入与故障处理

## 选数据源

只运行演示时，跳过本页。先确认你有权处理所选内容，并遵守平台条款。不要公用目录或公开服务，也不要把配置文件提交到 Git。本人导入与上游同步是两种来源，分别使用不同的 `ZY_HOME`。切换账号也需要新的目录。

### 方式一　导入本地文件

参照 [demo.json](../examples/demo.json) 制作 UTF-8 文件。文件上限 16 MiB，每批最多 50000 条。字段约定见 [API](api.md)。这是一种中间格式，不保证直接兼容任意版本的抖音导出文件。示例可直接测试。

```sh
export ZY_HOME="$HOME/.zhiyin-sample"
node src/cli.js import examples/demo.json --keep-text
node src/cli.js report
```

### 方式二　MCP 与 HTTP

本工具是客户端。参考 [上游使用说明](https://github.com/yunsur/douyin-mcp/blob/v0.1.0/README.md) 自行评估兼容性、账号风险、授权和本地 Cookie 存储。仅针对经授权、本机已有、受到访问控制的服务。确保服务只允许本机访问，配置上游的 `AUTH_TOKEN`。不要在公共网络监听，不要把令牌写进命令历史。这里不下载上游程序、不代登录，也不会复用其他软件的登录态。

在项目内执行 `npm ci --ignore-scripts` 安装 SDK。用安全的环境变量管理方式提供与上游相同的 `ZY_UPSTREAM_TOKEN`（16 到 512 个可见 ASCII 字符）。以下是 Bash 示例。配置是放在仓库外的本地文件，不要将输出贴到公共论坛。

```bash
export ZY_HOME="$HOME/.zhiyin-local"
export ZY_UPSTREAM_PORT=18080
read -rs -p '本机上游令牌 ' ZY_UPSTREAM_TOKEN
export ZY_UPSTREAM_TOKEN
node src/cli.js discover
```

`discover` 会在终端打印本人 UID、单聊对方 UID、会话标识和昵称。上游列表可能附带最近消息，本程序丢弃这些预览。把你选择的 UID 和自定别名填到仓库外的 JSON 文件，格式见 [selection.json](../examples/selection.json)。标识请写成十进制字符串。一次选 1 到 100 人，别名、UID 必须分别唯一。禁止使用群或他人的账号。

```sh
node src/cli.js sync "$HOME/selection.local.json" --transport auto --pages 5
node src/cli.js report
node src/cli.js watch "$HOME/selection.local.json" --interval 300
```

- 只从固定的 `127.0.0.1` 端口读。`auto` 优先 Streamable HTTP MCP。缺少工具或传输中断时，整批改用同服务的 REST 重新核对和读取。也可指定 `mcp` 或 `http`。两个入口共享账号与平台限制，不能互相恢复登录。
- 默认超时 12 秒。HTTP 短暂失败最多追加两次退避重试。拒绝访问、限流、账号变化、错误会话和游标循环不会触发切换。空列表明确报错，单聊空页在输出的 `empty` 计数中体现。单次同步失败不会提交半批记录。
- 每人从最新处向前最多取 5 页，每页至多 50 条。`--pages` 可选 1 到 100。遇到 `limited > 0` 说明更早的记录可能还没读到，增加上限再运行。每次回读一个窗口，按稳定 ID 去重。长时间离线或消息过多会有漏读风险。每批最多处理 50000 条，超限请缩小选择。
- 支持上游类型 7（文字）和 8（视频卡片）。其他格式记作 `skipped`。显式使用 `--enrich` 才会用数字作品 ID 为缺标题的卡片请求详情，每批最多 20 个作品。不会打开消息里的链接或下载媒体。请在首次导入时选择需要的选项，重复消息不会覆盖已存记录。
- `watch` 默认每 300 秒回读一次，最低 60 秒。网络故障或限流会增加间隔，其他错误退出等待处理。用 Ctrl+C 停止。启动看板请在第二个终端使用相同的 `ZY_HOME`，无需把上游令牌给看板。这个订阅没有调用抖音官方 Webhook。
- `no_verified_chats`、`missing_or_ambiguous_chat` 表示上游未提供可唯一核对的单聊。`not_authenticated`、`upstream_denied` 需检查本人授权。`different_archive_source`、`alias_mismatch` 需核对目录和名单。不要试图改动账号切换保护。

## 协议依据

| 只读工具 | 上游 HTTP（前缀 /api/v1） |
| --- | --- |
| check_login_status | GET /login/status |
| list_conversations | POST /im/conversations |
| get_conversation_history | POST /im/conversation/history |
| get_video_detail | POST /video/detail |

按 v0.1.0 的 [工具参数](https://github.com/yunsur/douyin-mcp/blob/v0.1.0/mcp_server.go)、[HTTP 路由](https://github.com/yunsur/douyin-mcp/blob/v0.1.0/routes.go)、[历史消息](https://github.com/yunsur/douyin-mcp/blob/v0.1.0/douyin/im_core.go) 和 [分享卡片](https://github.com/yunsur/douyin-mcp/blob/v0.1.0/douyin/im_media.go) 编写适配器。模拟服务用真实的 MCP 握手和工具调用，验证数字 ID、每页游标、收发方向、会话歧义、限流和错误恢复。模拟通过不代表平台可用。

[抖音开放平台事件列表](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/webhooks/event-list) 的私信事件有独立的权限要求。不能根据事件名称推断个人号有权限或可查完整历史。已有合规上游的开发者可在自己的服务中校验来源、转换消息，再通过本机导入接口接入。不要把本机 API 直接暴露为公网回调。

<a id="privacy"></a>
## 保留与删除

默认目录为用户主目录下的 `.zhiyin-douyin-archive`，可用 `ZY_HOME` 修改。默认不保留正文，消息与作品 ID 通过每库独立的 HMAC 摘要去重，别名和主题可见。密钥与索引保存在同一个本地数据库，摘要无法替代磁盘加密。别名建议使用化名。数据库和备份请限制为本人可访问。

在导入或同步时添加 `--keep-text` 会将新消息正文、视频标题按明文写入本地库。启动 `serve` 时再次指定才可查看和搜索已保存的正文。去掉选项不会清除以前已保存的内容。不要把服务令牌分享给无关程序。授权给第三方工具读取本地 API 时，该工具也有可能转发它读到的内容。

如需删除某人的归档，先停止同步并从名单移除，再运行 `node src/cli.js forget "本地别名"`。删除只影响本机记录，不会改变抖音消息或删除独立备份。要完全清除归档，请先关闭所有进程，确认目录只属于本程序，再自行清理该目录和备份。
