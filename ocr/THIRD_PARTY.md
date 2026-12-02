# OCR 第三方组件与许可证说明

本目录（`ocr/`）只包含**本项目自写的调用代码与依赖版本声明**，不包含任何第三方二进制或模型权重。真正的 OCR 技术栈全部来自上游第三方项目，且**不随本仓库分发**。

## 本目录内容（原创代码）

| 文件 | 作用 |
| --- | --- |
| `engine.py` | 模型加载、SHA256 完整性校验、构建期 manifest 生成 |
| `recognize.py` | 一次性 CLI：读取图片路径，向 stdout 输出 JSON，无网络监听 |
| `requirements.txt` | 固定的第三方依赖版本 |
| `THIRD_PARTY.md` | 本文件 |

## 第三方组件（不随仓库分发）

| 组件 | 版本 | 许可证 | 上游来源 | 说明 |
| --- | --- | --- | --- | --- |
| RapidOCR | 3.10.0 | Apache-2.0 | github.com/RapidAI/RapidOCR | OCR 编排框架 |
| PP-OCRv5（中文 mobile 版检测/识别）与 PP-OCRv4 方向分类模型 | — | Apache-2.0 | github.com/PaddlePaddle/PaddleOCR，由 RapidAI 转换为 ONNX | 模型权重，构建期获取 |
| ONNX Runtime | 1.23.2 | MIT | onnxruntime.ai（Microsoft） | 推理引擎 |
| opencv-python-headless | 4.12.0.88 | Apache-2.0 | opencv.org | 图像解码与预处理 |
| numpy | 2.2.6 | BSD-3-Clause | numpy.org | 数组运算 |
| Pillow | 13.0.0 | MIT-CMU / HPND | python-pillow.org | 图像打开与方向校正 |
| requests | 2.34.2 | Apache-2.0 | requests.readthedocs.io | RapidOCR 传递依赖；本项目运行时主动禁用其网络请求 |
| tqdm | 4.70.1 | MPL-2.0 AND MIT | tqdm.github.io | RapidOCR 传递依赖，用于进度显示；本项目不展示其进度 |

完整传递依赖（均精确锁定）：

| 组件 | 版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| certifi | 2026.11.20 | MPL-2.0 | requests TLS 根证书 |
| charset-normalizer | 3.5.3 | MIT | requests 字符集识别 |
| colorama | 0.4.6 | BSD-3-Clause | Windows 终端颜色，Linux 镜像不安装 |
| coloredlogs | 15.0.1 | MIT | ONNX Runtime 日志格式化 |
| colorlog | 6.12.0 | MIT | RapidOCR 彩色日志 |
| flatbuffers | 25.12.19 | Apache-2.0 | ONNX Runtime 运行时格式 |
| humanfriendly | 10.0 | MIT | coloredlogs 终端能力检测 |
| idna | 3.20 | BSD-3-Clause | requests 国际化域名处理 |
| mpmath | 1.3.0 | BSD-3-Clause | sympy 数值计算 |
| omegaconf | 2.4.0 | BSD-3-Clause | RapidOCR 配置 |
| packaging | 26.4 | Apache-2.0 OR BSD-2-Clause | 依赖版本处理 |
| protobuf | 7.36.2 | BSD-3-Clause | ONNX Runtime 协议数据 |
| pyclipper | 1.4.0 | MIT | OCR 多边形裁剪 |
| pyreadline3 | 3.5.6 | BSD-3-Clause | Windows 行编辑，Linux 镜像不安装 |
| PyYAML | 6.0.4 | MIT | RapidOCR 配置读取 |
| Shapely | 2.2.0 | BSD-3-Clause | OCR 几何计算 |
| six | 1.17.0 | MIT | RapidOCR Python 兼容工具 |
| sympy | 1.14.0 | BSD-3-Clause | ONNX Runtime 依赖 |
| urllib3 | 2.8.0 | MIT | requests HTTP 传输；运行时被本项目禁用 |

## 分发与获取方式

- 模型权重与 Python 虚拟环境（`venv/`）体积大且各有许可，已通过仓库根 `.gitignore` 排除（`/ocr/models/`、`/ocr/venv/`、`/ocr/__pycache__/`、`*.onnx`、`*.tgz`、`*.whl`），**请勿提交第三方二进制**。
- 镜像构建阶段（`python engine.py` → `prepare()` → `make_engine(build=True)`）按固定版本从各自上游拉取模型，并写入 `ocr/models/manifest.json`（记录文件名与 SHA256）。
- **运行时不联网下载**：若模型缺失或被篡改，`engine.py` 会直接失败（fail closed），不会回退到任何模型托管地址；代码还通过禁用 `requests` 的网络调用做二次保护。

## 运行时行为与隐私

- OCR 由 Go 后端在容器内以**短生命周期子进程**调用（`python recognize.py <临时图片路径>`），无 OCR 端口、无外部 API、无 API Key、运行时无模型下载。
- 上传图片由 Go 端写入系统临时目录（随机名、权限 `0600`、扩展名仅按检测到的 MIME 给定，不取用户文件名），子进程退出后整个临时目录被删除；图片字节**不会写入账簿数据目录**，识别文本仅在 HTTP 响应中返回。

## 许可证兼容性

- RapidOCR 的完整依赖树包含 `certifi` 的 **MPL-2.0** 和 `tqdm` 的 **MPL-2.0 AND MIT**。MPL-2.0 是文件级弱 Copyleft：以独立 Python 包形式安装、未修改其源文件时，不要求本项目整体改用 MPL；若修改这些包的文件，应按 MPL-2.0 公开相应修改。其余组件使用 MIT、Apache-2.0、BSD 等许可证，未发现 GPL、LGPL 或 AGPL。
- 主要合规义务：Apache-2.0 需保留 NOTICE 与版权声明；MIT 需保留版权与许可文本。构建镜像时应确保各 Python 包的许可证文本与 NOTICE 文件保留在 `site-packages` 的 `dist-info` 目录中（RapidOCR / PaddleOCR / ONNX Runtime 等均有此要求）。
- `ocr/requirements.txt` 已固定全部 26 个包，避免解析器重新落回存在已知漏洞的旧传递版本。扫描日期为 2026-12-03；依赖变化后必须重新执行 OSV 漏洞扫描和许可证检查。
- 根目录的许可证报告会同时核对每个 Python 包的精确版本和许可证登记；升级版本时若未重新核验，前端生产构建会直接失败。
- 本项目（Gift Book）本身以 MIT 许可证发布，见仓库根 `LICENSE`。
