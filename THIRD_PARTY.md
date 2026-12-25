# 第三方素材与软件说明

自有代码采用 [MIT](LICENSE)。各第三方组件、字体和权重适用其原许可。产品名称、图标中的平台标识和商标属于各权利人。项目与这些平台没有隶属关系。界面概念稿、纸飞机、天空、虚拟头像与示例插图为本项目借助图像生成工具创作，无真实用户照片。

| 组件 | 用途和上游许可 |
|---|---|
| [ical.js 2.2.1 源码](https://github.com/kewisch/ical.js/tree/277d52c8db379f133a88957793e03997a65307f4)、[对应发行源文件](https://registry.npmjs.org/ical.js/-/ical.js-2.2.1.tgz) | 原版 vCard 解析库，按 MPL 2.0 发布，构建时单独打包。完整许可随 THIRD_PARTY.txt 分发 |
| [BAAI BGE-small-zh-v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5)、[Xenova ONNX 转换](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/75c43b069aac4d136ba6bc1122f995fedcfd2781) | 中文向量、词表与分词配置。上游标注 MIT，见 [FlagEmbedding 许可](licenses/FlagEmbedding-MIT.txt)。使用现有量化版本，未重新训练 |
| [ONNX Model Zoo 的 MobileNetV2 INT8](https://github.com/onnx/models/tree/main/validated/vision/classification/mobilenet) | 图片和视频帧的 1000 类分类模型，文件 mobilenetv2-12-int8.onnx 在本项目命名为 vision.onnx。见 [Apache 2.0](licenses/ONNX-Models-Apache-2.0.txt)。未分发 ImageNet 数据集 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime)、[Hugging Face Tokenizers](https://github.com/huggingface/tokenizers.js) | 本机推理和分词。MIT 及 Apache 2.0。附 [ONNX Runtime 第三方声明](licenses/ONNX-Runtime-ThirdPartyNotices.txt) |
| [wllama](https://github.com/ngxson/wllama)、[llama.cpp](https://github.com/ggml-org/llama.cpp) | 可选的 WebAssembly 推理，MIT。[Qwen3 0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) 的 [Unsloth 量化文件](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF)由用户另行选择，不随安装包分发 |
| [React](https://github.com/facebook/react)、[idb](https://github.com/jakearchibald/idb)、[libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js)、[noble-hashes](https://github.com/paulmillr/noble-hashes) | 界面、IndexedDB、电话解析和本机文件摘要。MIT、ISC 等，含电话号码元数据声明 |
| [Noto Sans SC](https://fontsource.org/fonts/noto-sans-sc)、[Lucide](https://github.com/lucide-icons/lucide) | 本地中文字体 SIL OFL 1.1，组件图标 ISC 和 MIT 声明 |
| [Node.js](https://nodejs.org/) | 仅 Windows x64 便携包附带官方 Node 可执行文件和完整的 Node 许可声明 |
| [mtcute](https://github.com/mtcute/mtcute)、[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | 仅桌面端使用。主库为 MIT，独立 WASM 中含源自 TgCrypto 的 LGPL-3.0 组件。[对应源码和第三方许可](desktop-notices/README.md)随桌面版附送，脚本其余依赖的许可见桌面包 local-runtime/THIRD_PARTY.txt |
| [zip.js](https://github.com/gildas-lormeau/zip.js) | 本机按目录读取 X 官方存档的关注文件，BSD-3-Clause。浏览器使用原生压缩流，声明随网页分发 |
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)、[oauth4webapi](https://github.com/panva/oauth4webapi) | 仅桌面端使用，MIT。用于 Upload-Post MCP 和 X 的短期登录，实际包含的依赖及许可随桌面版提供 |
| Windows 蓝牙与 Apple 通知中心服务 | 桌面版附项目编写的 C# 源文件，调用已安装的系统组件。无第三方手机程序、蓝牙驱动或编译器随包分发 |
| [Chat XDK](https://github.com/xdevplatform/chat-xdk) | 仅离线互操作测试使用，不随前端和桌面包分发。构建和测试用的其余依赖以 package-lock.json 为准 |

模型地址和字节校验值见 [scripts/models.mjs](scripts/models.mjs)。生产构建从固定依赖和 licenses 目录收集完整声明，网站或本地启动后可打开 [THIRD_PARTY.txt](https://www.quicktestapp.com/THIRD_PARTY.txt) 查阅。
