# 三分钟试用「知音」MCP

需要 Node.js 24 以上。只做演示时无须账号、Cookie 或模型密钥。你可以使用支持 stdio 的客户端，或者自己运行本机 HTTP 服务。

## 路线一　标准输入输出

从[发布页](https://github.com/rivermetstar/zhiyin-router/releases/tag/douyin-v0.2.0)下载 tgz，核对 [SHA256](../downloads/SHA256SUMS.txt)，在下载目录执行一次。

```sh
npm install -g ./zhiyin-douyin-0.2.0.tgz
```

支持 mcpServers 的客户端可复制[示例配置](../examples/mcp.json)。若客户端找不到命令，可用源码方式，先在项目中运行 `npm ci --ignore-scripts`，把 command 写成 node，用绝对路径指向 src/cli.js，将 mcp 作为第二个参数。

```json
{
  "mcpServers": {
    "zhiyin-douyin": {
      "command": "zhiyin-douyin",
      "args": ["mcp"]
    }
  }
}
```

Codex CLI 安装后可以这样添加演示服务。

```sh
codex mcp add zhiyin-douyin -- zhiyin-douyin mcp
```

客户端负责启动进程，手动启动后终端静默等待 JSON-RPC 属于正常现象。默认只读内存中的虚构样本，不会连抖音，无须运行上游。想读取自己的本机归档时，先完成[授权导入或同步](connect.md)，核对 ZY_HOME，再显式把参数改成 `["mcp","--archive"]`。给客户端的环境只需归档目录，切勿注入上游令牌。别名、时间和话题也可能含个人信息，连接外部模型前请评估其隐私政策。

## 路线二　Streamable HTTP

安装 SDK 后在本机服务后加 `--mcp` 打开同源的 `POST /mcp`。默认关闭。下面的命令使用内存演示。把终端打印的链接中井号后面的临时值单独放到客户端的 Bearer 令牌配置，服务 URL 使用 `http://127.0.0.1:4286/mcp`。避免把这个值写进 URL 或公共配置。

```sh
node src/cli.js demo --mcp
```

正式归档按 [API 文档](api.md) 设置专用 ZY_API_TOKEN 后启动 `node src/cli.js serve --mcp`。无状态请求用 POST，未开启独立的 MCP GET 流。需要变更订阅时使用 /v1/events。MCP 和 REST 共享该进程的授权令牌。不要把启用了全文读取或导入的服务密钥交给不需要这些权限的客户端。优先使用独立的 stdio 进程。

## 可以直接问

| 试一句 | 调用的只读工具 |
| --- | --- |
| 这是样本还是我自己的归档，有多少人？ | douyin_status |
| 按人列出大家经常分享的话题，先看三位。 | douyin_people |
| 只看小满收到的萌宠视频记录，按日期列出来。 | douyin_history，使用 peer=小满，direction=in，kind=video，topic=萌宠 |
| 小狗第一次去露营，谁可能感兴趣，为什么？ | douyin_match |
| 阿澈和南星的共同话题是什么？ | douyin_common |
| 我贴一段视频文案和字幕，请找出作品 ID、话题和关键原句。 | douyin_brief |

查历史的结果最多 20 条，支持 `offset`、`limit`，下一页用返回的 `nextOffset`。只输出时间、方向、类型与话题。即使本地看板开启全文也不通过历史工具返回原文。brief 可处理用户主动粘贴的内容，默认不落盘。短链没有可验证的作品 ID 时会返回 hasShortLink，不会自动打开。

### 临时试用

不想全局安装时，支持 npx 的客户端可用 [mcp-npx.json](../examples/mcp-npx.json)。首次启动会下载指定版本和 SDK 依赖。若所在网络不能访问 GitHub 原始文件，请改用上面的本地安装方式。仅使用你信任的发行版本。
