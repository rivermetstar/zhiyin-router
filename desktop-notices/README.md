# 桌面连接器第三方组件

知音路由原创代码使用 MIT 许可。`local-runtime/THIRD_PARTY.txt` 列出桌面连接器直接打入脚本的第三方依赖和授权。Telegram 组件未随网页部署。

桌面包按原样使用 [@mtcute/wasm 0.32.9](https://github.com/mtcute/mtcute/tree/bfd0e3e5d856ca92529665754bd293889be1c941/packages/wasm)。其中包含源自 [TgCrypto](https://github.com/pyrogram/tgcrypto) 并由上游修改的 LGPL-3.0 组件。这里附有 [LGPL v3](LGPL-3.0.txt)、[GPL v3](GPL-3.0.txt) 及 [libdeflate、Teeny SHA-1、SHA256 的声明](WASM-NOTICES.txt)。

[随包源码](mtcute-wasm-source.tar.gz) 含上述提交的根目录许可和 `packages/wasm` 下所有源文件、测试与构建脚本。两个预编译文件与该提交内对应二进制逐字节相同，位于包中的 `local-runtime`。也可下载[完整上游代码](https://github.com/mtcute/mtcute/archive/bfd0e3e5d856ca92529665754bd293889be1c941.tar.gz)。

可按上游 `packages/wasm/lib/Makefile` 和 Dockerfile 编译替代版本。关闭应用后，将 API 兼容的 `mtcute.wasm` 和 `mtcute-simd.wasm` 替换至 `local-runtime`，重新启动。应用动态加载这两个独立文件。允许为了调试修改而进行逆向工程，第三方许可保留其各自授予的权利。
