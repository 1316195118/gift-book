# AGENTS.md · Gift Book（电子礼簿）

> 本文件是给 AI 代理与自动化工具看的项目说明（agents.md 开放规范）。WorkBuddy / Codex CLI / 其他工具都读这一份，**不要另建 `CODEBUDDY.md` 或 `.codebuddy/rules/`**：WorkBuddy 会优先读 `CODEBUDDY.md` 而忽略本文件，导致规则分叉。
>
> 本仓库是 **PUBLIC**。内网地址、主机名、设备账号口令一律不进仓库，本机部署拓扑记在已被 git 排除的 `.workbuddy/memory/MEMORY.md`。

## 项目概览

- 自托管电子礼簿：红白喜事礼金登记，面向中文现场多人手机录入，数据只留在自己的 NAS 或本机。
- 技术栈：Go 1.24+（`toolchain go1.27.5`，**纯标准库，无 go.sum**）后端 + Vue 3 / Vite 6 前端，前端产物经 `//go:embed all:webapp/dist` 嵌进单一可执行文件；存储为纯 JSON 文件（无数据库）。
- 可选 OCR：`ocr/` 为自写调用脚本 + `Dockerfile.ocr` 镜像阶段（第三方模型不随仓库分发，见 `ocr/THIRD_PARTY.md`）。
- 版本：当前 `2.4.93`。**权威版本源只有 `web/package.json` 的 `version`**；`cmd/giftbook/main.go` 的 `appVersion` 由嵌入的 `build.json` / `-ldflags -X` 注入，不硬编码。
- 部署入口只有一个：`ghcr.io/1316195118/gift-book:latest`（amd64 + arm64 多架构，统一含 OCR）。`update-vX.Y.Z-<arch>` 仅供容器内自更新。

## 目录结构

| 路径 | 作用 |
| --- | --- |
| `cmd/giftbook/` | 主程序入口（`main.go`）、旧数据迁移（`migrate.go`） |
| `cmd/oci-push/` | 纯标准库 OCI artifact 上传工具，发布工作流用它推 `update-vX.Y.Z-<arch>` |
| `internal/api/` | HTTP 路由与所有业务接口（Gift Book 主体） |
| `internal/store/` | JSON 文件存储（账簿、礼金、家庭、来宾、草稿、回收站） |
| `internal/ledger/`、`internal/auth/`、`internal/backup/`、`internal/update/`、`internal/oci/` | 账簿规则、认证与限流、备份、更新检查、OCI 客户端 |
| `web/` | Vue 3 + Vite 前端源码；`web/e2e/` 为 Playwright 端到端脚本 |
| `webapp/dist/` | 构建产物落点（内容不入库，`.gitkeep` 保留目录） |
| `scripts/` | 构建、版本校验、门禁、部署与压测脚本（`node` 执行） |
| `ocr/` | OCR 调用代码、依赖版本与许可证说明 |
| `data/`、`config/`、`rundata/`、`backups/` | 运行数据，**绝不入库**（含真实礼金记录） |
| `docs/launch-checklist.md` | 上线体验检查清单与人工确认项 |
| `DESIGN.md`、`PRODUCT.md` | 设计令牌与产品定义（改视觉/交互前先读） |

## 常用命令

环境：Go 1.27.5、Node.js 22.12+（构建号与前端都需要）。Windows 下用 Git Bash 执行 shell 片段。

```bash
# 一次性安装依赖
cd web && npm ci

# 前端开发（5173，/api 代理到后端 8099，热更新）
cd web && npm run dev

# 先起后端（隔离目录，别碰真实数据）
./giftbook.exe -addr 127.0.0.1 -port 18199 -data /tmp/gb-e2e/data -config /tmp/gb-e2e/config

# 完整构建：Vue → webapp/dist（含 build.json，带版本与构建号）→ giftbook.exe
node scripts/build.mjs
node scripts/build.mjs --skip-web     # 只重编二进制，复用已有 webapp/dist

# 版本一致性（版本权威源 web/package.json）
node scripts/check-version.mjs

# 维护门禁（在 web/ 下，等价于直接在根目录跑 scripts/*.mjs）
npm run check:comments && npm run check:fonts && npm run license:report \
  && npm run security:secrets && npm run links:check

# Go 侧
go vet ./... && gofmt -l ./cmd ./internal && go test ./...
CGO_ENABLED=1 go test -race ./...                      # CI 必跑；本机无 gcc 时可跳过
go test ./internal/api/ -run 'TestBackupRestore' -v    # 备份可用性演练

# 前端单测与 lint
cd web && npx vitest run --coverage
cd web && npx vitest run --sequence.shuffle            # 顺序依赖回归
cd web && npx eslint src && npm audit --audit-level=high

# 并发压测（先起隔离实例）
BASE=http://127.0.0.1:18099 node scripts/stress.mjs    # 默认 200 写 / 100 读

# E2E（先构建并启动隔离实例，BASE_URL 默认 http://127.0.0.1:18199）
cd web && BASE_URL=http://127.0.0.1:18199 npm run e2e:smoke   # 其余 e2e:* 见 web/package.json
```

**推荐本地验证顺序**：`go vet` → `gofmt -l` → `go test` → `npx eslint src` → `vitest --coverage` → `npm run test:shuffle` → 维护门禁 → `node scripts/build.mjs` → `git diff --check`。

## 编码约定

- **中文直注门禁**：`scripts/check-comments.mjs` 要求 Go / JS / Vue / Python 里**每个具名函数**正上方有直达业务语义的中文注释（`//`、`/* */`、`#`），不许写「初始化…」「对应的业务步骤」这类模板句。改完代码跑 `npm run check:comments` 自检。
- **前端注释**：只写用户能感知的结果；`web/src/lib/changelog.js` 的 `CURRENT` 与 `changelog-history.json` 同理，不写实现细节。
- **Go**：`gofmt` 必须干净；纯标准库，不引第三方依赖；错误一律返回/显式处理，不吞错。构建产物 `giftbook.exe`、`giftbook-linux-*` 等已被 `.gitignore` 忽略。
- **Vue/JS**：ESLint 有 `eslint-plugin-vue`、`eslint-plugin-no-unsanitized`（涉及 `v-html` 会被拦）；Vite 构建前会跑字体、设计令牌、许可证三道门禁。
- **设计令牌**：`web/src/styles/` 的 PWA 样式只许通过 `var(--token)` 取色（`scripts/check-design-tokens.mjs` 校验），令牌定义在 `DESIGN.md`；不许新增字体文件或外链字体（`check-fonts.mjs`），只用系统字体回退栈。
- **隐私与加密**：礼金在浏览器端加密后上传，服务端只存密文、不接触明文；来宾扫码确认前的明文暂存（`data/guest-inbox.json`，24h 过期、500 条上限、同名同额 5 分钟去重）是有意取舍，不要改回服务端明文入库。口令只在请求里传递，不写配置与日志。
- **多家庭隔离**：账簿、礼金、回收站、导出、SSE 全部按 `familyId` 校验，跨家庭统一 404；整站备份、家庭管理只允许管理员；成员只有「家庭备份」。多家庭必须有管理员密码，创建第二个家庭由服务端 403 `admin_password_required` 拦住。
- **红白主题**：`theme-festive`（红事）与 `theme-solemn`（白事）共用同一套 HTML/JS/API，**功能改动必须两个主题都生效**；主题差异只留在 CSS，不按主题分叉业务逻辑；白事不出现任何喜庆元素。
- **SSE**：`internal/api/stream.go` 的 `deliver()` 在缓冲满时挤掉最旧一条而不是丢新事件，不要退回 `select/default` 直接丢弃的写法。
- **vitest 隔离**：`web/vitest.config.js` 设了 `isolate: false` 提速。任何 `vi.mock` 测试必须在 `beforeEach` 里 `vi.resetModules()` + 动态 `import()`，否则会因其他文件先加载真实模块而偶发失败（参考 `web/src/lib/__tests__/draft-sync.test.js`）。
- **E2E 顺序硬规则**：`family-code`、`admin-family` 会让共享实例常驻多家庭模式，之后匿名建账类用例都会撞 401 `family_required`，所以它们**必须固定在 CI 的 E2E 末尾**；新增 E2E 插到它们之前。E2E 里建账不要写死日期（UTC 与 UTC+8 结论不同），用相对日期。
- **小屏约束**：短屏只压留白，不缩字号（≥14px）与触控目标（≥44px）；空状态文案区分「还没有记录」「筛选没结果」「金额格式需要调整」，不合并成一句。
- **版本号**：开发、审计、测试阶段**保持当前版本号不动**，只在用户明确要求发布且本地验证全部通过后才递增，并统一更新。
- **changelog**：可以先在工作区把更新说明写好（留在 `web/src/lib/changelog-history.json` 顶部），不删历史，发布时再补版本号与日期。
- **README 截图**：`cd web && npm run e2e:shots` 重拍 6 张图，需干净数据目录；切换分类的确认框与统计弹窗是 modal，脚本里不能按 Esc。
- **不要写无用途的新 README / CHANGELOG 文件**；临时产物写系统 `%TEMP%` 或已被忽略的 `.tmp-*`，用完即删。

## 发布流程（仅当用户说「推送 / 发布 / push」才执行）

日常改代码、构建、本地测试后**停在本地**，不自动 push。收到明确的推送/发布指令后，按下面 7 步做完才算完成：

1. **本地验证全部通过**：
   ```bash
   cd web && npm ci && cd ..
   node scripts/check-version.mjs
   cd web && npm run check:comments && npm run check:fonts && npm run license:report \
        && npm run security:secrets && npm run links:check && cd ..
   node scripts/build.mjs
   go vet ./... && gofmt -l ./cmd ./internal && go test ./...
   go test ./internal/api/ -run 'TestBackupRestore' -v
   cd web && npx vitest run --coverage && npx vitest run --sequence.shuffle && npm run lint
   cd web && npm audit --audit-level=high
   ```
   并发压测先起隔离实例再跑 `BASE=http://127.0.0.1:18099 node scripts/stress.mjs`；涉及前端/交互改动再跑 `docs/launch-checklist.md` 的「自动回归」与 `web/package.json` 中的 `e2e:*`。
2. **升版本并统一引用**：权威值在 `web/package.json`；改完跑 `node scripts/check-version.mjs`，它校验 `web/package.json`、`web/package-lock.json`（2 处）、`scripts/build.mjs`、`scripts/deploy-pve.sh`、`Dockerfile`、`Dockerfile.ocr`、`web/src/lib/changelog.js` 的 `APP_VERSION`。同时在 `web/src/lib/changelog-history.json` 顶部补该版本条目（日期、`t`/`text`）。
3. **提交并推送 `main`**。提交信息沿用 `feat:` / `fix:` / `perf:` / `release:` 前缀；发布提交写 `release: vX.Y.Z <一句话>`，正文列用户可感知的变化 + 验证结果。
4. **打 `vX.Y.Z` 标签并推送**，触发 `.github/workflows/ocr-image.yml`（`on: push tags: ['v*']`）。只推 `main` 不会发布；标签必须与 `web/package.json` 版本严格一致，否则工作流报错退出。
5. **等 GitHub Actions 全部通过**：`ci.yml`（`build-test` + `e2e-smoke`）与 `Release image`（多架构 `latest` + `update-package` 矩阵）。
6. **验证产物**：GHCR `ghcr.io/1316195118/gift-book:latest` 为 amd64+arm64 多架构，且存在 `update-vX.Y.Z-amd64` / `update-vX.Y.Z-arm64` 自更新包。
7. **确认网页更新检查能发现新版本**（`/api/update/check`），之后才向用户报告发布完成。

后续真实环境更新（PVE 测试机 → 用户确认 → NAS）属于部署动作，不在本仓库内自动执行；NAS 是用户真实数据环境，更新前必须备份 `www`，不要在上面做写入型测试。

## 部署与安全约束

- 用户部署入口始终只有 `ghcr.io/1316195118/gift-book:latest`；`update-vX.Y.Z-<arch>` 不是用户部署标签。
- Docker Compose 的 `environment` 只保留 `TZ=Asia/Shanghai`；容器内更新代理走网页配置（`GIFTBOOK_UPDATE_PROXY` 同理），不写进 compose。
- `/data` 与 `/config` 必须持久化：`/config` 存认证状态、自动备份、自更新二进制与代理配置。
- **不在仓库、日志、提交信息或对话中写入 NAS、PVE 或其他设备的密码**；部署脚本只从环境变量 `GB_PW` 等读取，SSH 口令只作当次命令的环境变量，不回显。
- 不改既有设备 IP、端口与目录约定；不恢复已删除的旧容器。
- 数据边界：`data/`、`config/`、`rundata/`、`backups/` 含真实数据，任何测试/脚本不得默认连到真实实例；优先用 `-data/-config` 指向临时目录。
- 工作树以 `D:/dianzilibu`（`main`）为准，其他副本只作只读对照，不要在其中提交。
