# 知音 · 抖音 MCP

刷到「小狗第一次去露营」，是谁总给你发宠物视频，又是谁最近常聊户外？知音用你授权的单聊记录整理线索。输入一句话，可以看到相关的朋友、匹配的话题和次数，再自己决定要不要分享。

这个独立分支只做抖音。**默认在本机运行，不发私信，不读浏览器 Cookie，不把聊天发给在线模型。** 演示中的 4 位联系人、20 条记录都是虚构的。

[下载独立演示页](https://github.com/rivermetstar/zhiyin-router/raw/refs/heads/douyin/downloads/zhiyin-demo.html) · [源码与安装包](https://github.com/rivermetstar/zhiyin-router/releases/tag/douyin-v0.2.0) · [API 与订阅](docs/api.md) · [连接与限制](docs/connect.md)

![知音本机演示，左侧查看话题，右侧查看按时间排列的分享](docs/demo.png)

## 接进自己的助手

用一句话找出谁常发露营、谁总分享萌宠，再从日期和次数核对依据。6 个只读工具兼容 stdio 和 Streamable HTTP。无需先配置真实账号。**第一次接入默认只读虚构样本**。

[助手配置及示例问法](docs/mcp.md) · [参考项目与设计取舍](docs/compare.md) · [下载 npm 安装包](https://github.com/rivermetstar/zhiyin-router/raw/refs/heads/douyin/downloads/zhiyin-douyin-0.2.0.tgz)

安装 Node.js 24 后，用一条命令启动看板演示。首次运行 npm 会下载发行包和依赖。也可下载后核对[校验值](downloads/SHA256SUMS.txt)再安装。

```sh
npx --yes https://raw.githubusercontent.com/rivermetstar/zhiyin-router/douyin-v0.2.0/downloads/zhiyin-douyin-0.2.0.tgz demo
```

## 先玩一分钟

单文件演示下载后用浏览器打开即可，全程离线。也可以用 [Node.js 24 LTS](https://nodejs.org/) 从源码运行，演示不依赖上游服务。

```sh
git clone -b douyin --single-branch https://github.com/rivermetstar/zhiyin-router.git zhiyin-douyin
cd zhiyin-douyin
npm run demo
```

打开终端打印的本机链接。点「找同好」，示例会匹配到阿澈（户外 5 次）和小满（萌宠 4 次）。切到「萌宠」，能找到 5 条视频记录，其中两次分享指向同一个作品，所以只计 4 个。点「重置」再试试咖啡和摄影。关闭进程后演示数据清空。

## 三种用法

| 目的 | 入口 | 需要什么 |
| --- | --- | --- |
| 回顾已有数据 | `node src/cli.js import file.json`，然后 `node src/cli.js report` | [规范化 JSON](examples/demo.json)，只导入有权处理的记录 |
| 连接上游 | `discover` 核对账号，`sync` 按名单读取，`watch` 定期读取 | 独立部署且已授权的本机 [douyin-mcp v0.2.0](https://github.com/yunsur/douyin-mcp/tree/v0.2.0) 服务，详见[配置](docs/connect.md) |
| 供别的应用使用 | `node src/cli.js serve` | 你单独设置的本机访问令牌。提供历史、筛选、话题、匹配和变更订阅 |

路径是「获授权的数据源 → 本机 SQLite → 同一个分析器 → 看板 / REST / SSE」。无需订阅其它平台。SSE 通知来自本地归档变更，不能凭空取得平台私信权限。

## 怎么算

- 只用对方发来的文字、分享卡片标题和你另行提供的字幕。每位朋友独立统计。对同一作品，保留消息记录，只让最新一次分享参与计分。
- [可读的中文词表](src/topics.js)包含 14 个日常话题，允许多标签。明确拒绝、部分敏感表述和纯链接不作为话题依据。无标题、无命中则不猜。同一条「湖边露营」可以作为户外线索，一句「我不喜欢露营」不会计入。
- 匹配分数为各命中话题的权重和。视频权重 2，文字 1。以筛选结果最新消息为基准，每过 45 天权重减半。次数是实际命中的条数，无时间折扣。多标签可重复贡献不同主题。
- 根据文字线索给出回顾，不能理解所有反讽或转述，也不会自动看完视频。词频不能确定对方的喜好。没有自动发信、写入已读状态或批量触达的接口。

## 隐私与验证范围

普通模式默认只保存本地别名、时间、方向、类型、主题及用于去重和校验的带密钥摘要。数据库本身没有加密。明确添加 `--keep-text` 才会保存新导入的正文与视频标题，查看也要加该选项。演示使用虚构内容，允许全文查看。请阅读[保留、删除和访问控制](docs/connect.md#privacy)。

这是社区项目，未获抖音官方背书。已用离线样本与真实协议的本地模拟服务验证代码。**没有用真人账号实测本版本**。个人号能否读取、能翻多少页取决于上游、登录状态、权限和平台规则。若聊天列表为空，程序不会编造成功，更不会尝试绕过访问限制。

## 从源码验证和打包

```sh
npm ci --ignore-scripts
npm test
npm run standalone
npm pack
```

测试只启动临时的本机服务。独立演示输出在 `dist/zhiyin-demo.html`，安装包可用 `npm install -g ./zhiyin-douyin-0.2.0.tgz` 安装，随后运行 `zhiyin-douyin demo`。Windows、macOS 和 Linux 均需 Node.js 24 或更高版本运行 CLI。没有向 npm 公共注册表发布。

依据 [MIT](LICENSE) 开源。单聊核对、长数字 ID 处理和部分词表沿用 [知音路由](https://github.com/rivermetstar/zhiyin-router/tree/edd13b8c2d357e9cf2b320337b574343bc159529) 的思路与代码。使用 [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)，不分发第三方抖音二进制。

## 给朋友看

发[离线演示页](https://github.com/rivermetstar/zhiyin-router/raw/refs/heads/douyin/downloads/zhiyin-demo.html)，打开直接试。也可以把 [免全局安装的 MCP 配置](examples/mcp-npx.json) 加进支持 npx 的客户端。请只分享演示文件，不要打包自己的归档、名单或令牌。
