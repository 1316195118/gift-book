# 第三方组件、字体与素材许可说明

本文件是 Gift Book 的许可证审计入口，最近一次核验日期为 2026-12-03。
项目自身以 MIT 许可证发布，详见 [LICENSE](LICENSE)。

## 结论

- 前端运行时 npm 依赖均为 MIT、ISC 或 BSD 宽许可证，未发现 GPL、LGPL、AGPL、
  MPL 或未知许可证。
- Go 主程序只使用标准库，`go.mod` 没有第三方模块依赖。
- 仓库不随应用分发字体文件，也没有 `@font-face`；只使用设备操作系统提供的字体
  回退栈。因此包内没有可删除的字体资产，也不存在项目自行分发字体带来的授权问题。
- OCR 组件不随仓库或前端包分发，但会安装进带 OCR 的发布镜像；完整 26 个
  Python 依赖的许可证、版本和 MPL-2.0 义务见
  [ocr/THIRD_PARTY.md](ocr/THIRD_PARTY.md)。
- 封面素材来源和原创生成约束见
  [web/src/assets/covers/SOURCES.md](web/src/assets/covers/SOURCES.md)。

## 前端 npm 运行时依赖

以下结果来自 `web/package-lock.json`，可用 `npm run license:report --prefix web`
重新生成。统计不含项目自身包。

| 许可证 | 包数量 |
| --- | ---: |
| MIT | 46 |
| ISC | 8 |
| BSD-2-Clause | 1 |
| BSD-3-Clause | 1 |
| **合计** | **56** |

直接运行时依赖：

| 组件 | 锁定版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| Vue | 3.5.44 | MIT | 前端响应式视图与组件运行时 |
| qrcode | 1.5.4 | MIT | 账簿、宾客和来访链接的二维码生成 |

其余运行时包均由上述直接依赖传递引入，仍为同一组宽松许可证。MIT、ISC 和
BSD 许可证在分发时需要保留对应版权声明与许可证文本。构建命令会运行
`scripts/collect-licenses.mjs`，把 56 个运行时包的原始许可证文件写入
`web/dist/licenses/`；Docker 镜像同时保留该目录、项目许可证和本说明。

## 开发工具链

开发依赖共 244 个包，主要为 MIT，另含 Apache-2.0、BSD、ISC、MPL-2.0、
Python-2.0 和 CC0 等许可证。它们只用于本地开发、测试、覆盖率和构建，不进入
浏览器运行时包：

| 许可证 | 包数量 |
| --- | ---: |
| MIT | 201 |
| Apache-2.0 | 17 |
| BSD-2-Clause | 11 |
| ISC | 9 |
| BSD-3-Clause | 2 |
| MIT OR CC0-1.0 | 1 |
| MIT-0 | 1 |
| MPL-2.0 | 1 |
| Python-2.0 | 1 |
| **合计** | **244** |

其中 `eslint-plugin-no-unsanitized` 为 MPL-2.0，仅在 ESLint 开发检查中使用；
`argparse` 的 Python-2.0 许可证来自开发工具的传递依赖。二者不进入生产前端
分发包，不对运行时包施加 Copyleft 义务。

## 字体

当前设计令牌只引用操作系统字体：

- 界面字体：`-apple-system`、Segoe UI、PingFang SC、Microsoft YaHei UI、
  Microsoft YaHei、Noto Sans CJK SC、Source Han Sans SC。
- 宋体/衬线回退：Source Han Serif SC、Noto Serif CJK SC、Songti SC、STSong、
  SimSun。
- 楷体回退：Kaiti SC、STKaiti、KaiTi、Songti SC、STSong。

仓库中没有 WOFF、WOFF2、TTF、OTF、EOT 或 TTC 文件，也没有自托管字体声明。
设备实际采用哪种字体由操作系统决定。商业系统和随机预装字体的商用范围以其
OEM/系统许可为准；Noto CJK 和 Source Han 字体本身使用 SIL Open Font License。
本项目不分发这些字体，因此不需要把上游字体文件打进前端包。

`npm run check:fonts --prefix web` 会在检测到字体文件或新增 `@font-face` 时失败，
同时扫描已知远程字体服务、远程 `@import` 和字体扩展名。生产构建会自动执行这
道门禁；容器内没有 Git 时会回退到排除依赖与构建目录的文件遍历。检测到任何
字体分发或远程引用时，维护者必须先补充许可证核验。

## Go 与运行镜像

- `go list -m all` 只返回本模块 `giftbook`，没有第三方 Go 模块。
- 运行时镜像使用 Alpine Linux、`tzdata` 和 `ca-certificates`；构建阶段使用
  Node.js、Go、Dockerfile frontend 和 Alpine 基础镜像。它们不复制进前端业务包，
  但会构成最终容器文件系统，其版权和许可证文本由对应上游镜像与系统包提供。
- 发布前应继续扫描基础镜像和系统包漏洞；镜像升级时应复核 Alpine 生命周期。

## OCR

OCR 当前未启用，相关接口由能力开关隐藏。若构建带 OCR 的镜像，必须继续遵守
`ocr/THIRD_PARTY.md` 中的 Apache-2.0、MIT 和 BSD 义务，并保留上游 NOTICE 与
许可证文件。模型权重和 Python 虚拟环境已被 `.gitignore` 排除，不得提交仓库。
OCR 的 26 个 Python 包全部使用精确版本锁定。`certifi` 采用 MPL-2.0，
`tqdm` 采用 MPL-2.0 AND MIT 复合许可证，均以未修改的独立包形式安装。完整
依赖树已通过 2026-12-03 的 OSV 复扫，不再命中已知漏洞。

生产构建还会自动运行许可证报告门禁。npm 依赖直接从锁文件读取；OCR 的每个
Python 包同时核对精确版本与许可证登记，版本变化会阻止构建，避免沿用旧版本
的许可证结论。2026-12-03 使用 Trivy 0.77.0 对 Go、npm 和 pip 清单执行全等级
漏洞扫描，结果均为 0；该结果不等于最终容器基础镜像和系统包已经零漏洞，发布
前仍须在有容器运行时的环境扫描最终镜像。

CI 会执行函数注释、字体、许可证、硬编码密钥和 OSV 源码依赖扫描，并分别验证
两个 Dockerfile 的前端构建阶段。完整多架构镜像、OCR 模型加载和最终容器文件
系统仍由标签发布工作流及发布前镜像扫描负责。

## 复核命令

```powershell
npm run license:report --prefix web
npm run check:fonts --prefix web
npm audit --prefix web --json
go list -m all
go run github.com/google/osv-scanner/v2/cmd/osv-scanner@latest scan source -r .
```

依赖、字体或素材发生变化时，应同步更新本文件及相应来源说明。
