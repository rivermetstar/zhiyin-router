# 公开项目调研与取舍

**目的**　让第一次试用的人免登录看到效果，让已有授权数据的开发者能把同一个本机归档接进不同的助手。围绕一个具体问题设计工具。「小狗第一次去露营」会让我想到哪些朋友，有什么依据？

## 覆盖范围

2026-12-26（北京时间）检索 GitHub 公开仓库，覆盖 `douyin mcp`、`抖音 mcp`、`douyin-mcp in:name`、`抖音 私信 MCP`、`douyin topic:mcp-server`、`dy-mcp in:name`、`douyin topic:mcp`、`抖音 MCP 聊天记录`。另查了 npm 上的同类工具和重复包装。

GitHub 搜索包含大量分叉，以及名字里带「dy」但无关的开发工具。按 `fork:false` 复查，八组结果按仓库名去重后有 796 项。按名称或描述包含 Douyin、抖音及专题候选缩小到 406 项。成功取得默认分支根目录 README.md 的 382 项，有 361 个不同的文档版本。其余 24 项未取得该文件。表格包含相关视频工具、订阅服务和整合项目。不能将总数理解为可用的抖音 MCP 数量，私有仓库、未被索引的项目和检索上限之外的结果也不在内。

[可核对的检索表](survey.csv)列出公开项目名、文档的 Git blob 标识和关键词。IM、captions、paging、stdio、streamable、readonly 分别表示文档提及私信、字幕、分页、标准输入输出、Streamable HTTP、只读等词。否定句和多平台描述也会命中，仅用于初筛。详细对比如下，未把第三方的功能自述当作实测结果。

## 哪些做法进入了知音

| 参考项目 | 参考点 | 在本项目中的实现 |
| --- | --- | --- |
| [yunsur/douyin-mcp](https://github.com/yunsur/douyin-mcp/tree/v0.1.0) | 同一后端提供 MCP、HTTP 和历史游标 | 对照源码适配两种协议，只调用四种读取操作，保留长数字 ID |
| [Lozzi1910/Douyin-mcp](https://github.com/Lozzi1910/Douyin-mcp) | 将列会话和读消息拆成不同操作 | discover 先核对，sync 再按 UID 选人，不凭昵称开聊 |
| [WU079/dsh-douyin-subagent](https://github.com/WU079/dsh-douyin-subagent) | 处理空会话、模糊身份和复杂工具列表 | 把授权失败、空历史、缺少会话、达到页数上限分开，只暴露六个工具 |
| [Sereneoned/douyin-readonly-mcp](https://github.com/Sereneoned/douyin-readonly-mcp) | 只读工具集 | 进程默认启动虚构样本。没有私信发送、代登录或任意工具代理 |
| [miko684/douyin_claw_mcp](https://github.com/miko684/douyin_claw_mcp) | 本机控制台和轮询状态 | 用独立 watch 回读，已提交的本机变化可由 SSE 续订 |
| [LIghtJUNction/douyin](https://github.com/LIghtJUNction/douyin) | CLI、stdio、HTTP 和离线分析 | 一套数据层服务看板、命令行、两种 MCP 传输与 REST |
| [Kuhakucai/douyin-mcp](https://github.com/Kuhakucai/douyin-mcp) | 结论应有时间和证据 | 每个主题给出计数、视频与文字构成、最近时间，可回到历史核对 |
| [NoRegret-L/douyin-world-mcp](https://github.com/NoRegret-L/douyin-world-mcp) | 大结果只取需要的部分 | MCP 分页默认 5 条，最多 20 条，回传 nextOffset。历史工具始终不返回正文 |
| [521w/douyin-mcp](https://github.com/521w/douyin-mcp) 和 [yc-w-cn/douyin-mcp-server](https://github.com/yc-w-cn/douyin-mcp-server) | 从粘贴的分享文本识别作品 | 提取已知域名里的数字 ID，丢弃追踪参数。短链仅标记，不请求网址 |
| [yzfly/douyin-mcp-server](https://github.com/yzfly/douyin-mcp-server) 和 [juziguai/douyin-mcp-server](https://github.com/juziguai/douyin-mcp-server) | 把转写或字幕作为视频分析输入 | 可导入已授权字幕补充标题，默认不保留字幕。没有内置下载器、语音识别或图像识别 |
| [like-attract/video-to-note](https://github.com/like-attract/video-to-note) 和 [HuangYincan/VideoNote-MCP](https://github.com/HuangYincan/VideoNote-MCP) | 按来源提取内容、生成可复查笔记 | brief 从用户提供的文字去重摘录，保留片段序号，材料不足就标明只有链接 |
| [yunsur/douyin-mcp-skills](https://github.com/yunsur/douyin-mcp-skills) | 按用途组织调用步骤 | 提供可复制配置和从「这条发给谁」开始的示例问法 |

直接兼容的账号上游以第一行所列版本为准。其他项目用于功能比较，没有把它们的代码、依赖或登录过程拼装进发行包。非官方工具可能受到平台限制。本文没有评测真实账号的成功率。

## 刻意保留的边界

公开内容解析、企业开放平台私信、个人号会话是三种不同的数据来源。标题、字幕和历史记录都只能作为待分析材料。助手可以建议分享对象，但无法用知音直接发送消息。用户把归档交给外部助手前应当了解该助手的数据处理方式。
