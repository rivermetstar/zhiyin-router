# 本机 HTTP API

不需要上游即可先试 JSON 导入。以下 Bash 命令为本地 API 生成一次性令牌。不要与上游复用。使用同一个终端测试，另开终端时需要自行安全地设置同一密钥。只在需要本地数据写入时加 `--allow-import`。

```sh
export ZY_HOME="$HOME/.zhiyin-sample"
export ZY_API_TOKEN="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
node src/cli.js serve --allow-import --keep-text --port 4286 &
server_pid=$!
base=http://127.0.0.1:4286/v1
auth="Authorization: Bearer $ZY_API_TOKEN"
curl -fsS -H "$auth" "$base/status"
curl -fsS -H "$auth" -H 'Content-Type: application/json' --data-binary @examples/demo.json "$base/import"
curl -fsSG -H "$auth" --data-urlencode 'topic=萌宠' --data 'kind=video' "$base/history"
curl -fsS -H "$auth" "$base/report"
curl -fsS -H "$auth" -H 'Content-Type: application/json' -d '{"text":"小狗第一次去露营"}' "$base/match"
curl -N -H "$auth" -H 'Last-Event-ID: 0' "$base/events"
# Ctrl+C 退出订阅，再关闭服务
kill "$server_pid"
```

访问 `http://127.0.0.1:4286/` 可打开本机看板，输入相同的访问令牌。令牌允许 32 至 128 个英文字母、数字、短横线或下划线。接口仅允许本机同源请求或无 Origin 的本机客户端。不要把令牌放在 URL 中。示例中的 curl 参数可能对本机其他用户可见，请只在本人使用的设备上运行。不要记录请求、分享终端截图或用公网隧道转发。

| 方法与路径 | 返回或行为 |
| --- | --- |
| GET /v1/status | demo、keepText、allowImport、topics 和当前 revision |
| GET /v1/history | items 数组，按时间降序。未保留或未开放正文时 text 为 null |
| GET /v1/report | messages 统计记录数，people 含每人的收发数、不同视频数、主题计数、时间、权重和摘要 |
| POST /v1/match | 传入 `{"text":"小狗第一次去露营"}`，最多 1000 字。返回命中的话题和按分数排序的别名、依据。只给建议 |
| POST /v1/import | 需显式启用，接收下述 JSON。返回 added、duplicates、revision，单批事务提交 |
| GET /v1/events | 服务端发送事件（SSE），可用 Last-Event-ID 续读。事件只含版本号、条数和写入时间 |

三个查询接口 history、report、match 都支持参数 `peer`（别名全等）、`direction=in|out`、`kind=video|text`、`topic`、`from`（含）、`to`（不含）、`q`（已保留正文的子串，需开启正文访问）。时间为 Unix 毫秒。只有 history 支持 `limit`（默认 50，最大 200）与 `offset`（默认 0）。收到变更后请刷新首屏，避免并发写入影响偏移量。筛选先于统计，选「发出」不会把自己说的话算到朋友头上。

### 规范化 JSON

```json
{
  "messages": [
    {"id":"m1","peer":"示例甲","at":1759657800000,"direction":"in","kind":"video","videoId":"v1","text":"小狗把落叶当成了飞盘"},
    {"id":"m2","peer":"示例甲","at":1759657800100,"direction":"out","kind":"text","text":"动作还挺快"}
  ]
}
```

`id` 在同一别名下必须稳定且唯一。视频另需 `videoId`。两种 ID 是 1 至 100 个 ASCII 字母、数字、点、下划线或短横线组成的字符串。`peer` 是本地唯一化名，最长 48 个 UTF-16 码元。正文或视频标题最多 4000 个码元，缺失标题用空串。单次 HTTP 请求最多 2 MiB，需指定 application/json。重试同批次不会多计。文件导入与本机 POST 使用同一来源标识，请勿将不同账号的数据写到同一个目录。

### SSE 消费

不带 Last-Event-ID 时仅订阅连接后的变化。先拿 status 的 revision，再获取所需快照，最后用该版本订阅可覆盖中间的更新。客户端处理后保存最后的 id，掉线用相同请求头重连。每次有实际新增或删除的事务触发一次 changed，删除时 added 为 0。若传入版本超过当前版本会收到 reset，此时重新获取快照。浏览器原生 EventSource 不支持自定义鉴权头，可用支持流式 fetch 的客户端。心跳约 15 秒一次。

```text
id: 1
event: changed
data: {"seq":1,"added":20,"ts":1761357600000}
```

错误以 JSON 的 error 字段返回。400 表示筛选或记录不合法，401 表示缺少或无效授权，403 表示跨域或未开启功能，409 表示归档身份冲突，413 表示体积超限。所有接口都没有发送私信的能力。

### 文案与字幕（0.2）

POST /v1/brief 接收 JSON，包含 text（至多 2000 个码元，可含抖音长链接）以及可选的 transcript（至多 24000 个码元）。在本地返回 videoIds、hasShortLink、topics、highlights 和 source。摘录的 line 为按中英文句末标点和换行拆分的序号。返回的是原句摘录，不能代表已看过视频。不会下载内容，不跟随链接。

规范化导入时，视频消息也可带同样上限的 transcript 字段。它只与标题一起用于提取话题，不写入正文列。请只传你有权限处理的字幕。MCP 接口的独立启用方式见 [接入助手](mcp.md)。
