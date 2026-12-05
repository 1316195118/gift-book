# 电子礼簿 · Gift Book

红白喜事礼金登记，数据只留在自己的 NAS / 本机。Go 单文件二进制 + Vue 3 前端（Vite 构建，产物由 `//go:embed` 内嵌），纯 JSON 存储、无数据库、无需注册；也可用单个容器从 GHCR 公开镜像一键部署。

> 由旧版（PHP 单页）重写而来：界面与流程保持一致，后端改为 Go（纯标准库），前端为 Vue 3 + Vite，构建产物 `webapp/dist/` 嵌入单一可执行文件。OCR 识别保留第三方组件，见 `ocr/THIRD_PARTY.md`。

## 特性

- **前后端一体**：Vue 3 + Vite 构建 → `//go:embed` 嵌入 Go 单文件二进制；也可用单容器 / GHCR 公开镜像一键运行
- **音效与点击反馈**：落印、喜字金点、点击涟漪与 Web Audio 合成音效，可在「账簿设置 → 交互反馈」里即时开关（提示音默认关闭），遵循系统减动效偏好，白事不出现喜庆元素
- **隐私优先**：礼金在浏览器端加密后上传，服务端只存密文，不接触明文
- **红白双主题**：红事「囍」、白事「奠」两套配色与封面，互不串色
- **竖排礼簿**：传统竖排，金额实时转大写，同名 / 同额自动提醒
- **封面模板**：红白各 5 套模板、9 款封面，全部由 CSS / SVG 现画，不含图片素材
- **记录留痕**：只改不删，每次纠错留快照，详情可看时间轴
- **异常核对**：自动汇总非整十金额、小额、同名、大额与 OCR 低置信度记录，核对状态按本机保存，修改后自动复审
- **来宾档案**：在本次会话已解锁的账簿内聚合来宾往来、回礼记录与涉及账簿
- **操作人标识**：多人共用时可记录录入、纠错和回礼的操作人，并随礼金密文保存
- **年度报告**：按年份生成人情往来、关系结构、重点宾客与回礼进度报告，可打印为 A4 PDF
- **首屏轻量**：首页与主账簿按需拆包，启动请求并行合并；内嵌静态资源自动 gzip 并在进程内复用压缩结果，带哈希产物长期缓存
- **导出打印**：Excel 明细、A4 横向 PDF、Word；字号与页边距可调
- **扫描录入**：可选 OCR，拍照识别后加密导入；低置信度草稿可单独筛选复核
- **离线可用**：断网暂存，恢复后按 `requestId` 去重补传
- **安全防护**：管理员密码 + 家庭访问码 + 账簿管理密码 + IP 防爆破
- **仪式感反馈**：录入落「囍 / 寿 / 奠」印、红事建簿撒喜字金点；遵循系统减动效偏好，也可手动选完整动效，白事不出现任何喜庆元素
- **备份迁移**：一键导出整站 zip 换机即恢复；另有定时自动备份和备份健康中心，`data/` 只放账簿、`config/` 放认证与备份包
- **公网扫码**：宾客码和来访码可共用一个自定义 HTTPS 域名，复制链接与二维码始终使用同一地址；支持 NAS 自带外网中转接入

## 界面预览

| 红事首页 | 白事首页 |
| --- | --- |
| ![红事首页](docs/images/home-red.png) | ![白事首页](docs/images/home-white.png) |

| 新建账簿 | 记账页 |
| --- | --- |
| ![新建账簿](docs/images/setup.png) | ![记账页](docs/images/ledger.png) |

| 统计 | 手机端 |
| --- | --- |
| ![统计](docs/images/stats.png) | ![手机端](docs/images/mobile.png) |

---

## 快速开始

### 方式一：直接运行二进制

```bash
# Windows
giftbook.exe

# Linux x86_64
./giftbook-linux-amd64

# Linux ARM64（NAS、树莓派）
./giftbook-linux-arm64
```

浏览器打开 `http://<机器IP>:8099`。账簿数据默认写到可执行文件旁的 `data/`，认证配置、自动备份包等其余文件写到旁的 `config/`。

### 方式二：Docker 部署

公开镜像已发布到 GitHub Container Registry，新建 `docker-compose.yml` 粘贴以下内容即可部署，无需下载源码：

```yaml
name: gift-book

services:
  gift-book:
    image: ghcr.io/1316195118/gift-book:latest              # 始终跟随最新发布，无需修改版本号
    container_name: gift-book                               # 容器名
    user: "1000:10"                                         # 权限：以 UID:GID 运行（绿联 UGOS Pro 首用户为 1000:10）
    ports:
      - "8099:8099"                                         # 宿主机:容器 端口映射
    environment:
      - TZ=Asia/Shanghai                                    # 时区
    restart: unless-stopped                                 # 容器策略：开机自启 + 异常重启
    volumes:
      - /volume1/docker/gift-book/data:/data                # 账簿数据持久化
      - /volume1/docker/gift-book/config:/config            # 认证、备份与自更新二进制持久化
    deploy:
      resources:
        limits:
          cpus: "2"                                         # CPU 核数上限
          memory: 512M                                      # 内存上限
    ulimits:
      nofile:
        soft: 65536                                         # 多人访问与 SSE 长连接
        hard: 65536
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8099/api/ping"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 10s
```

```bash
docker compose up -d
```

浏览器打开 `http://<机器IP>:8099`。

- 部署只有一个入口：`ghcr.io/1316195118/gift-book:latest`。它是同时支持 amd64 / arm64、并统一包含 OCR 的多架构镜像，无需选择其他标签或修改版本号；执行 `docker compose pull && docker compose up -d` 即可拉取并启动最新发布。镜像已内置默认启动参数（`-addr 0.0.0.0 -port 8099 -data /data -config /config`），compose 里无需再写 `command`。
- 容器内自更新会始终显示当前版本、发布状态，以及检查、下载、安装和重启进度。更新包从 GHCR 拉取并写入 `/config/giftbook`；镜像默认在安装完成后优雅退出，并由 `restart: unless-stopped` 拉起新版本，因此 `/config` 必须持久化。NAS 无法直连 GitHub / GHCR 时，可在网页「本机与关于 → 程序更新」里填写并保存 HTTP 代理，无需修改 Compose 环境变量。
- 服务默认不限制 HTTP 并发连接，适合多人同时访问；礼金列表读取使用共享读锁，可并行响应，写入仍串行保证 JSON 原子性。Compose 将文件描述符上限提高到 65536，健康信息会返回当前实时同步连接数。
- 普通 Linux / Windows / 其他 NAS：把 `volumes` 两行改成 `./data:/data`、`./config:/config`，删掉 `user` 行，`deploy` 一段可整体删除。
- 账簿数据与其余文件分别持久化在两个目录，升级容器不会丢数据：

| 容器目录 | 宿主机目录 | 用途 |
| --- | --- | --- |
| `/data` | `/volume1/docker/gift-book/data` | 账簿数据（`events.json`、`gifts_*.json`、`.trash/`） |
| `/config` | `/volume1/docker/gift-book/config` | 认证状态、自动备份、自更新二进制与代理配置、其余非数据文件 |

也可以直接用 `docker run`：

```bash
docker run -d --name gift-book \
  -p 8099:8099 \
  -v "$(pwd)/data:/data" \
  -v "$(pwd)/config:/config" \
  -e TZ=Asia/Shanghai \
  --restart unless-stopped \
  ghcr.io/1316195118/gift-book:latest
```

如需自行构建镜像（需要 Docker；Dockerfile 为 Node / Go / Alpine 三阶段，分别构建 Vue 前端、编译 Go、产出运行镜像）：

```bash
git clone https://github.com/1316195118/gift-book.git
cd gift-book
docker build -t gift-book:latest .
```

### 方式三：从源码构建

需要 Go 1.27.4+（修复标准库 HTTP 并发安全漏洞）和 Node.js 22.12+（构建 Vue 前端与构建号）。已有最新 `webapp/dist/` 时也可直接 `go build`，此时构建号显示为 `dev`：

```bash
build.bat          # Windows：编译 giftbook.exe
./build.sh         # Linux/macOS：产出无后缀的 giftbook
```

前端 `web/` 是 Vue 3 源码，`npm run build` 产出 `web/dist/`，构建脚本拷到 `webapp/dist/`（由 `//go:embed all:webapp/dist` 嵌入二进制）。产物落在仓库根目录：Windows 是 `giftbook.exe`，Linux/macOS 是 `giftbook`（发布包里的 `giftbook-linux-amd64` 等是另行交叉编译重命名的）。

或分步：

```bash
node scripts/build.mjs        # npm run build → webapp/dist → 写 build.json → go build
# 或最简：go build -o giftbook ./cmd/giftbook
```

### 常用参数

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-port` | `8099` | 监听端口 |
| `-addr` | `0.0.0.0` | 监听地址，只给本机用可设 `127.0.0.1` |
| `-data` | 可执行文件旁的 `data/` | 账簿数据目录，只放 `events.json`、`gifts_*.json`、`.trash/` |
| `-config` | 可执行文件旁的 `config/` | 认证状态、自动备份设置与备份包、其余非数据文件 |
| `-open` | 关闭 | 启动后自动打开浏览器 |
| `-version` | — | 打印版本 |

环境变量 `GIFTBOOK_DATA_DIR` / `GIFTBOOK_CONFIG_DIR` 等价于对应参数。

| 可选环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `GIFTBOOK_TRUST_PROXY=1` | 关闭 | 仅在可信反向代理后开启，允许读取 `X-Forwarded-For` / `X-Forwarded-Host` / `X-Forwarded-Proto` |
| `GIFTBOOK_TRUSTED_PROXY_CIDRS` | 空（信任所有来源） | 可信代理来源 IP/CIDR，逗号分隔，例如 `127.0.0.1/32,172.16.0.0/12`；非空时只采信这些来源的转发头 |
| `GIFTBOOK_TRUST_PROXY_HOPS` | 1 | 可信代理层数。`X-Forwarded-For` 从右往左取第 N 个地址；单层反代保持默认，CDN → Nginx → 应用这类两层链路设为 2 |
| `GIFTBOOK_FORCE_HTTPS=1` | 关闭 | 仅在前方已有可信 HTTPS 终止层时开启；HTTP 请求会 308 跳转，HTTPS 响应带 HSTS |
| `GIFTBOOK_PUBLIC_URL` | 自动 | 如 `https://giftbook.example.com`，用于宾客/来访链接、`robots.txt`、`sitemap.xml` 和绝对社交分享地址；网页保存的公开地址优先 |
| `GIFTBOOK_SETUP_TOKEN` | 空 | 首次设置管理员密码时额外要求的部署口令 |
| `GIFTBOOK_UPDATE_PROXY` | 空 | 容器内检查/下载更新所用的 HTTP 代理 |

局域网直接通过 `http://10.x.x.x:8099` 访问时不要开启 `GIFTBOOK_FORCE_HTTPS`，否则浏览器会被重定向到一个没有 HTTPS 监听的地址。同一实例既需要局域网 HTTP 直连、又偶尔通过 HTTPS 反向代理访问时，也应保持 `GIFTBOOK_FORCE_HTTPS` 为空；反向代理应传递原始 `Host` 与 `X-Forwarded-Proto`，写请求会同时兼容直连和代理后的同源访问。只有所有访问都固定经过 HTTPS 代理时，才开启强制 HTTPS。

### 公网宾客码、来访码与绿联 HTTPS 中转

站点管理员可在「设置 → 公开访问地址」或宾客/来访登记面板中填写自己的 `https://` 根域名。保存后会写入 `config/site-config.json`，无需重启，复制链接与新生成的二维码立即生效。家庭成员只能查看当前地址与来源，不能修改；多家庭部署仍必须先设置管理员密码。

地址优先级为：网页保存的域名 → `GIFTBOOK_PUBLIC_URL` → 当前页面自动检测。只接受 `http://` / `https://` 根地址，不接受账号密码、查询参数、`#` 片段或 `/giftbook/` 这类子路径。清除网页保存值后会回退到环境变量或自动检测。

绿联 UGOS、群晖或其他 NAS 自带的公网反向代理可以作为通用 HTTPS 入口使用，不需要专用接口。注意：绿联客户端通过 UGREENlink / `ugdocker.link` 生成的桌面快捷入口通常先跳转绿联账户登录，外部宾客无法匿名打开，不能直接作为扫码地址。请先在手机无痕窗口和移动流量下验证“无需 NAS 或绿联账户即可访问”，再继续配置：

1. 在 NAS 的外网访问中心启用 HTTPS 域名或中转地址，并确认它能从手机流量打开。
2. 将该域名的根路径 `/` 反向代理到礼簿容器映射的 `8099` 端口；目标可填 NAS 局域网 IP 的 `http://<NAS-IP>:8099/`，或反代容器内的对应地址。
3. 把 NAS 给出的 HTTPS 根地址（例如 `https://giftbook.example.com`）填到「公开访问地址」。
4. 只有当反向代理确实传入可信的 `X-Forwarded-For`、`X-Forwarded-Host`、`X-Forwarded-Proto` 时，才设置 `GIFTBOOK_TRUST_PROXY=1`；建议同时设置 `GIFTBOOK_TRUSTED_PROXY_CIDRS` 为反代所在网段，避免直连端口伪造转发头。不要为了隐藏配置问题而盲目开启。
5. 如果仍保留局域网 `http://<NAS-IP>:8099` 直连，不要设置 `GIFTBOOK_FORCE_HTTPS=1`。只有所有访问都固定经过 HTTPS 反代时才启用强制跳转。
6. 保存后分别用酒店/会场 Wi-Fi 和手机流量打开复制链接，并实际扫描新生成的二维码；旧二维码不会自动改写，需要重新生成或重新分享。

服务端不会硬编码某家 NAS 的中转域名或接口。网页保存失败、配置损坏或中转暂时不可用时，会安全回退到环境变量或当前主机；自动检测地址可能只在内网可用，面板会明确提示。

**旧版 `rundata/` 自动迁移**：使用默认目录启动时，若可执行文件旁存在旧的 `rundata/`，且 `data/events.json` 尚不存在，启动时会把 `events.json`、`gifts_*.json`、`.trash/` 复制到 `data/`，把认证状态、自动备份设置、`backups/` 等其余文件复制到 `config/`。迁移只复制、不删除、不覆盖已有文件，`rundata/` 原样保留，确认无误后可自行归档；之后每次启动检测到 `data/events.json` 已存在就自动跳过。显式指定 `-data` / `-config` 或对应环境变量时视为自定义部署，不自动迁移，需自行把旧文件放进对应目录。

---

## 数据与安全

### 存储

纯 JSON 文件。`data/` 只放账簿数据，`config/` 放其余全部文件，两个目录可分别挂载、分别备份：

```
data/
├── events.json                   账簿清单
├── families.json                 家庭清单、访问码哈希与会话代数
├── gifts_<eventId>.json          单本账簿的礼金（只含密文）
└── .trash/                       删除的账簿、家庭归档、导入前的旧数据

config/
├── auth-state.json               管理员密码状态
├── auth-throttle.json            登录失败计数
├── autobackup.json               自动备份设置
├── audit.log                     创建/删除家庭、改码、还原等管理操作记录
├── backups/                      整站定时备份包（auto-*.zip）
├── family-backups/<familyId>/    每个家庭单独的定时备份（auto-*.zip）
└── ...                           其余非数据文件
```

指向旧版 PHP 部署的 `data/` 目录仍可直接读取既有账簿（用 `-data` 指过去即可），账簿格式本身没有变化。

每次写入都是「写临时文件 → fsync → 原子改名」，断电最多回到上一版完整文件。

### 加密

- 礼金内容由**浏览器**用管理密码加密后上传，服务端只存密文，从不接触明文。
- v2 格式：PBKDF2-SHA256(310k) 派生密钥 → AES-256-CBC + HMAC-SHA256（先加密后认证）。
- 旧版 `Salted__`（EVP_BytesToKey/MD5）密文仍可解开，打开账簿后逐笔自动升级。
- 管理密码丢失无法恢复；接口从不回传可离线比对的摘要。

### 接口安全

- 所有写接口校验同源 `Origin`，跨站请求直接 403。
- 账簿钥匙走 `X-Ledger-Key` 请求头，服务端存 `HMAC-SHA256(钥匙, 每本随机盐)`。
- 管理员密码与账簿钥匙的连续输错共用 IP 防爆破，锁定时间指数增长（1→30 分钟）。
- 公开宾客入口带隐藏蜜罐字段和进程内滑动窗口限流，降低脚本灌库风险，同时不会把正常多人写请求串行化。
- 静态资源与接口分离，API 一律 `no-store`。
- 响应统一带 CSP、`nosniff`、同源 Referrer 与权限策略；仅在 HTTPS 请求上发送 HSTS。
- `GIFTBOOK_FORCE_HTTPS=1` 可把 HTTP 以 308 跳转到 HTTPS，只应在可信 HTTPS 反向代理之后开启。

管理员密码用于进入所有家庭、管理家庭与整站备份，与家庭访问码、单本账簿的管理密码相互独立。首次设置默认无需额外验证，局域网内任何能打开页面的人都可以抢先设置；部署到不受信任的网络时，建议设置环境变量 `GIFTBOOK_SETUP_TOKEN`（任意足够长的口令）：设置后首次设置管理员密码必须同时提供该口令，界面会显示「设置口令」输入框。

开启多家庭（创建第二个家庭）时强制要求先设置管理员密码；多家庭模式下管理员密码不能关闭。位于受信任反向代理之后时，可再设 `GIFTBOOK_TRUST_PROXY=1`，让 `X-Forwarded-For` 参与防爆破，并让 `X-Forwarded-Host` 与 `X-Forwarded-Proto` 参与 Cookie 的 HTTPS 判断和写请求同源核对。

写接口会核对浏览器 `Origin` 的协议、主机和端口，并明确拒绝 `Sec-Fetch-Site: cross-site`。如果 HTTPS 反向代理改写了内部 `Host` 或协议，可信代理传入的 `X-Forwarded-Host` 与 `X-Forwarded-Proto` 会参与精确同源核对，较旧浏览器不必依赖 Fetch Metadata 也能正常创建和保存；其他来源仍会被拒绝。反向代理仍建议保留原始 `Host`，或设置 `GIFTBOOK_TRUST_PROXY=1`、正确的转发头与 `GIFTBOOK_PUBLIC_URL`。JSON 写接口还要求 `Content-Type: application/json`，以拦截跨站普通表单。

### 多家庭

- **家庭门**：用家庭访问码进入各自家庭；免访问码家庭点名称直接进入，家庭之间看不到彼此的账簿。访问码不能与其它家庭重复；历史上留下的重码会在登录时列出候选家庭让你选。
- **管理员密码**：首页「设置 → 管理员密码」设置。管理员登录后可进入所有家庭，并管理家庭与整站备份。
- **强制要求**：创建第二个家庭前必须先设置管理员密码；多家庭模式下不能关闭管理员密码。
- **家庭备份**：首页「设置 → 家庭备份」，只含当前家庭的账簿与礼金密文，可导出和还原，不影响其他家庭；管理员开启家庭自动备份后，成员还能下载/还原服务器上的定时家庭备份。还原相当于覆盖整家账簿，需要重新输入一次家庭访问码；开放家庭只能由管理员还原。
- **整站备份**：只对管理员显示，包含全部家庭、账簿与家庭清单。
- **删除家庭**：家庭管理 → 删除家庭，需要输入家庭名称并再次输入管理员密码；账簿、礼金与这个家庭的服务器自动备份一起归档到 `data/.trash/family-*`，不会物理删除。恢复归档时备份会挂回新家庭。
- **家庭设置**：家庭成员可改家庭名、换访问码；改码后其他设备立即失效，管理员可一键退出该家庭所有设备。
- **家庭归档、总览与操作记录**：管理员可在设置里恢复已删除家庭、查看各家庭账簿数与备份状态，以及高危操作留痕。

### 忘记密码怎么办

三层密码（单本账簿的管理密码、家庭访问码、站点管理员密码）互相独立，先确认忘的是哪一层。任何操作前都先把 `data/` 与 `config/` 各复制一份。

| 忘了什么 | 处理方式 |
|---|---|
| 单本账簿的管理密码 | 服务端只存校验值，无法反推。可用「家庭备份」里更早的副本还原（会覆盖这本账簿），或直接放弃这本账簿里的密文。 |
| 家庭访问码 | 管理员登录后在「设置 → 家庭管理 → ⋯ → 重置访问码」重设。连管理员密码也没有时：停服，编辑 `data/families.json`，删掉该家庭的 `accessHash` 与 `salt` 两个字段（它就变成开放家庭），启动后进入该家庭立刻重设访问码。 |
| 站点管理员密码 | 停服，把 `config/auth-state.json` 改名备份（如 `auth-state.json.bak`），再启动——访问保护回到未开启状态，随后在「设置 → 管理员密码」重设。多家庭部署必须重设，否则不能创建、管理家庭。 |

编辑 `families.json` 属于手工改数据，改完先用 `python -m json.tool data/families.json` 之类的命令确认 JSON 合法再启动。

### 备份

首页「设置 → 备份与恢复」打开整站备份面板（仅管理员）：可「立即备份全部账簿」、「上传备份文件」还原，也能下载 / 删除已有备份包；可同时开启「每个家庭单独备份」，为每个家庭生成独立 zip 并按份数保留。家庭成员使用「设置 → 家庭备份」导出、下载或还原自己的家庭。记账页「设置 → 数据」可导出单本账簿。也可直接把两个目录一起打包：

```
tar czf giftbook-backup-$(date +%F).tgz data/ config/
```

只要账簿数据就只打包 `data/`；`config/` 里是认证状态与自动备份包，换机恢复时按需带上。

---

## 扫描礼簿（可选）

OCR 引擎不在二进制里。默认读取可执行文件旁的 `ocr/` 目录：

```
ocr/
├── engine.py           # 模型加载、SHA256 校验、构建期 manifest
├── recognize.py        # 输入图片路径，stdout 输出 {"success":true,"data":{"lines":[...]}}
├── requirements.txt    # 固定的第三方依赖版本
├── THIRD_PARTY.md      # 第三方组件清单与许可证说明
├── models/             # 模型权重（不入库，构建期获取）
└── venv/bin/python     # 依赖环境（不入库；Windows 为 venv\Scripts\python.exe）
```

4 个自写源码文件已随仓库提供；`models/` 与 `venv/` 体积大且各有许可，由 `.gitignore` 排除，需按 `ocr/THIRD_PARTY.md` 自行准备。也可用环境变量 `GIFTBOOK_OCR_PYTHON`、`GIFTBOOK_OCR_SCRIPT` 指定。未配置时界面会明确提示「当前部署未内置 OCR」，其余功能不受影响。

### 镜像选择与按需加载

- 正式发布使用 `Dockerfile.ocr` 构建单一多架构镜像，并只更新 `ghcr.io/1316195118/gift-book:latest`；该镜像同时支持 amd64 / arm64，并包含 OCR 引擎。可用 `docker buildx imagetools inspect ghcr.io/1316195118/gift-book:latest` 查看架构。
- **按需加载**：OCR 不作为常驻服务。收到识别请求时 Go 才拉起一个短生命周期的 Python 进程，`engine.py` 此时校验三个模型的 SHA256 并加载；进程结束即释放内存。模型缺失或校验失败时直接失败关闭，运行时不会联网下载。
- 前端按 `/api/capabilities` 的 `ocr` 字段决定是否显示入口；没有引擎的部署不会露出不可用的按钮。

---

## 目录结构

```
cmd/giftbook/        Go 入口（参数、嵌入资源、旧 rundata/ 迁移、优雅退出）
internal/api/        HTTP 接口、静态资源、OCR 桥接、备份
internal/auth/       管理员密码、Cookie、防爆破
internal/ledger/     账簿管理密码校验
internal/store/      JSON 文件存储（原子写、事务、回收站）
web/                 Vue 3 前端源码（Vite 构建）
web/src/views/       首页 / 模板 / 创建 / 记账四个页面
web/src/components/  弹窗、离线提示、收款码、访问闸门
web/src/lib/         逻辑库（加解密、离线队列、导出、打印、OCR、动效与音效）
web/src/styles/      设计系统 CSS（含 motion.css 交互层）
webapp/dist/         构建产物（Go embed 目录，内容不入库、仅保留 .gitkeep）
scripts/build.mjs    统一构建脚本
scripts/api-test.mjs 接口端到端测试
scripts/ui-check.mjs 无头浏览器界面验证
```

---

## 多人实时同步

同一服务上多台设备可同时打开同一账簿：任意设备录入 / 修改 / 删除后，其它打开该账簿的页面会通过 SSE 自动刷新（保留当前页码），无需手动刷新；断线自动重连。

实时通知只包含记录 id 与类型，**礼金内容仍是端到端密文**，不经过推送通道。

联调：`node web/scripts/realtime-smoke.mjs`（需先起 :18299 隔离实例）

---

## 并发与容量

数据是单进程 JSON 文件：`data/events.json` 存账簿，`data/gifts_<id>.json` 存每本账簿的礼金。理解下面几点，就能判断适不适合自己的场景：

- **写入串行**：所有写操作（礼金、账簿、家庭、备份配置）共用一把进程内互斥锁，一次只处理一个写请求。单条礼金只有几十 KB，家用规模感知不到排队；但这不是给「几十台设备同时批量导入」设计的。
- **读取可并发**，但打开一本账簿会一次性读取并解密该账簿的全部礼金。单本账簿越大，手机端打开越慢——建议单本控制在几千条以内，超出时用多本账簿分册。
- **账簿列表**需要按账簿数量逐个读取礼金文件来统计人数，账簿很多（上百本）时列表会变慢。
- **不支持多实例**：两个进程同时写同一个数据目录没有跨进程锁，会互相覆盖。PVE 预览与 NAS 正式环境各自使用独立数据目录，不要指到同一个卷。
- **升级路径**：如果确实需要更高并发，建议把存储换成带事务的数据库（SQLite 起步），并把礼金改成按页拉取；接口层与前端渲染逻辑可以基本保留。

---

## 测试

```
node scripts/api-test.mjs      # 建账 / 加密礼金 / 并发保护 / 备份恢复 / 非法输入
node scripts/ui-check.mjs      # 22 项界面验证
node scripts/theme-sweep.mjs   # 红白两套主题逐页截图 + 串色 / 用词检查
node scripts/layout-audit.mjs  # 版面体检：重叠 / 挡字 / 裁切 / 隐形 / 素材不等大 / 对比度
node scripts/print-proof.mjs   # 打印打样：出 A4 横向 PDF + 分页图，查溢出与串色
node scripts/smoke.mjs <url>   # 只读冒烟，用来验线上部署（不建任何账簿）
node web/scripts/e2e-smoke.mjs # 按钮响应 / chunk 404 / 版本提示（先起 :18299 隔离实例，用系统 Edge）
node web/scripts/fuzz-all.mjs  # 全功能乱字符：API 边界 / XSS / 超长 / 控制字符 / 持久化
```

`api-test.mjs` 会断言数据目录里只有它自己建的账簿，所以要对着一个空目录的实例跑：

```bash
./giftbook.exe -addr 127.0.0.1 -port 18299 -data /tmp/gb -config /tmp/gb &
BASE=http://127.0.0.1:18299 node scripts/api-test.mjs
```

`layout-audit.mjs` 把 13 个页面 / 弹窗 × 红白两套 × 桌面和手机两个宽度共 52 种组合走一遍，
按几何和计算样式找七类毛病，比肉眼翻截图稳。`print-proof.mjs` 可以用
`PRINT_FONT=xlarge PRINT_MARGIN=wide` 验证极端排版设置下版心不会被撑破。

### 部署到测试机

把程序推到 Proxmox 宿主机下的 LXC 容器里。脚本会先探测目标容器是否存在：存在则按 Docker 方式部署，否则回退到旧的 systemd 服务方式。

```bash
PVE_HOST=192.168.1.10 GB_PW='<root 密码>' scripts/deploy-pve.sh
```

`npm run build` 产出前端 → 拷入 `webapp/dist/` 并写构建号 → 交叉编译 linux/amd64 → scp 到宿主机 → **停容器**（二进制正在执行，直接覆盖会报 `Text file busy`）→ `pct push` 替换 → `docker compose up -d` → 健康检查。

| 变量 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `PVE_HOST` | 是 | — | Proxmox 宿主机地址 |
| `GB_PW` | 是 | — | 宿主机 root 密码，只从环境变量读，不写进仓库 |
| `PVE_USER` | | `root` | 登录宿主机的用户 |
| `CT_ID` | | `100` | 目标 LXC 容器编号 |
| `DOCKER_DIR` | | `/opt/gift-book-docker` | 容器内 compose 目录（容器部署用） |
| `CONTAINER` | | `gift-book` | 容器名，存在则走容器部署 |
| `REMOTE_BIN` | | `/opt/giftbook-go/giftbook` | 仅 systemd 回退时用：程序路径 |
| `SERVICE` | | `giftbook` | 仅 systemd 回退时用：服务名 |
| `APP_URL` | | 不检查 | 设了就在更新后请求一次确认返回 200 |

版面体检还支持压力场景（超窄屏 / 大字 / 长文本 / 动画开启）：

```bash
AUDIT_WIDTHS=320,768 LARGE_TEXT=1 STRESS=1 MOTION=no-preference \
  node scripts/layout-audit.mjs http://127.0.0.1:18099/
```

两个界面脚本都通过 CDP 驱动浏览器，先开一个带调试端口的实例：

```bash
msedge --headless=new --remote-debugging-port=9334 --user-data-dir=/tmp/edge-ui about:blank
```

调界面用 Vite 开发服务器：`cd web && npm run dev`（默认 5173，`/api` 已配置代理到后端 8099），改源码即时热更新，不必反复编译 Go。要验最终产物时跑 `node scripts/build.mjs` 重新生成 `webapp/dist/` 并编译二进制。

---

## 许可证

MIT。全部源码自写；`ocr/` 目录只包含本项目自写的调用代码与依赖版本声明。

OCR 依赖的第三方组件**不随本仓库分发**，各自按其许可证单独授权：RapidOCR 与 PP-OCRv5 模型为 Apache-2.0，ONNX Runtime 为 MIT，其余 Python 依赖见各自发行包。完整清单、出处，以及构建镜像时必须保留的许可文本/NOTICE 要求见 `ocr/THIRD_PARTY.md`。模型文件与 `venv/` 已由 `.gitignore` 排除，请勿提交第三方二进制。

## 自动备份

首页「设置 → 备份与恢复 → 自动备份」可开启定时备份：按 1 小时 / 6 小时 / 12 小时 / 每天 / 每周把全部账簿打包成 zip，存到配置目录的 `config/backups/`，按设定份数自动清理旧文件，也可随时点「立即备份一份」或单独下载某一份。开启「每个家庭单独备份」后，同一时间还会在 `config/family-backups/<familyId>/` 下为每个家庭各生成一份，家庭成员可在「家庭备份」里自行下载或还原。

设置存在配置目录的 `autobackup.json`，不含任何密钥；备份包与设置同在 `config/`，`data/` 里不会出现任何非账簿文件。

## 界面定制

样式按职责分层，加载顺序就是层叠顺序（见 `web/src/main.js` 的 import 顺序），后面的文件只做加法：

| 文件 | 负责 |
| --- | --- |
| `styles/tokens.css` | 设计令牌：两套主题的色阶、字号、间距、圆角、动效曲线 |
| `styles/base.css` | 重置、排版、焦点环、可访问性 |
| `styles/atmosphere.css` | 纸张底纹与光、印章、进场与落印动效 |
| `styles/utilities.css` | 少量通用原子类 |
| `styles/components.css` | 按钮、输入框、弹窗、开关等公共组件 |
| `styles/screens.css` | 首页 / 模板页 / 创建页 / 记账页的版面 |
| `styles/cover.css` | 礼簿封面（屏幕、预览、打印共用一套） |
| `styles/ocr.css`、`styles/print.css` | 扫描界面、打印版式 |
| `styles/large-text.css` | 大字模式：重定义 `--fs-*` 字号令牌（叠加层，须在 `tokens.css` 之后） |
| `styles/motion.css` | 动效与「减弱动态效果」适配（叠加层） |

改配色只动 `tokens.css`；改版面动 `screens.css`；改封面动 `cover.css`；调大字倍率动 `large-text.css`。`motion.css` 是最后加载的覆盖层，调整样式层级时不要把它前移。

### 动效与交互反馈

交互反馈统一收在 `web/src/styles/motion.css`（最后加载的叠加层）与 `web/src/lib/` 的 `feedback.js` / `sound.js` / `notify.js` / `prefs.js`：

- **落印**：录入成功在录入面板落「囍 / 寿 / 奠」印；红事 + 完整动效为金色印光（`is-festive`），减动效下改纯淡入淡出（`is-static`），白事一律素印。
- **喜庆 / 素净反馈**：红事创建账簿成功撒一枚「囍」与 8 个金点；白事改为一圈素银淡墨扩散（`gb-solemn-wave`），不出现任何红金与喜字；失败、减动效一律不生成（JS 判断 + CSS 兜底）。
- **点击指向**：全局 `pointerdown` 委托生成以点击位置为中心的涟漪，按钮悬停抬升、按下沉降；独立裁剪层不改宿主 `overflow`，不会切掉下拉菜单。
- **通用 toast**：`notify.js` + `components/ToastStack.vue` 提供右上角堆叠提示（成功 / 信息 / 警告，最多 3 条、进度条、悬停暂停、可手动关闭）。保存设置、导入备份等成功反馈不再用弹窗打断，错误仍用弹窗（更醒目）。
- **页面与翻页过渡**：`setRoute()` 记录方向写入 `data-view-direction`，往里走从右进、返回从左回、进入记账页是翻开账簿；礼簿翻页与汇总数字变化各有一次性反馈。
- **音效**：`sound.js` 用 Web Audio API 合成 8 种短音（点击、落印、喜庆、成功、警告、翻页、主题、白事素音），零外部音频资源；**默认关闭**，首页「静音 / 音效开」或记账页「设置 → 交互反馈」均可开启，开启时即时试听。白事只用低沉素音，减动效或关闭时完全静音。
- **可访问性**：弹窗打开自动聚焦、ESC 关闭、Tab 焦点陷阱、关闭后焦点归还触发按钮；首屏有轻量骨架屏，空账簿有 CSS 绘制的引导插画。
- **降级**：所有 `@media (prefers-reduced-motion: reduce)` 块都带 `:root:not(.motion-full)` 守卫，系统开减动效时用户仍可显式选完整动效；`base.css` 的通用块会把所有动画时长归零，因此新增动效自动继承降级；打印时 toast、喜庆 / 素净反馈与涟漪全部隐藏。
- **开关入口**：记账页「设置 → 交互反馈」提供「点击、落印与建簿提示音」与「始终播放完整动效」两个开关，首页另有音效快捷开关；切换后立即生效、存在本机 `localStorage`（`giftbook_sound` / `giftbook_motion`），不写入账簿数据、不随「保存」提交。提示音默认关闭，需 `giftbook_sound=on` 才启用。

### 两套主题互不借色

红事取**洒金宣纸 + 朱砂 + 赤金**，白事取**素宣 + 青黛 + 素银**。
白事页面不出现红与金（连「删除」按钮也用暖炭色而非红色），红事页面不使用青黛系冷色 ——
石青虽然在传统彩画里与朱金同席，但它和白事主色太接近，会让人误以为打开错了账簿。

`node scripts/theme-sweep.mjs` 会把两套主题的 13 个页面与弹窗各走一遍，
自动检查**串色**（计算样式里出现对方主题的色相）和**用词**（白事页面出现喜庆字眼，或反之），
并逐页截图到 `.shots/sweep/`。

---

## 许可证与版权

本项目以 **MIT License** 开源，版权归 **Gift Book contributors** 所有，详见 [LICENSE](LICENSE)。

- 可自由使用、修改、分发（含商业用途），但需在副本或衍生作品中**保留版权声明与本许可声明**。
- 软件按「现状」提供，不附带任何担保；账簿数据请自行定期备份（应用内可开启自动备份）。
- 运行时依赖：前端仅 Vue 3（MIT）；后端只使用 Go 标准库（BSD 许可），无第三方服务端依赖。

> 如需改用更严格的许可证（例如要求衍生作品同样开源的 AGPL-3.0），
> 替换根目录 `LICENSE`，并同步更新本节与 `web/package.json` 的 `license` 字段即可。

## 一键回滚

发布后要退回旧版本，用仓库里的 `scripts/rollback.sh`，只换程序、不动账簿数据：

```bash
# 同时回滚 PVE 和 NAS 到 v2.4.30
GB_PW='<PVE root 密码>' NAS_PW='<NAS 账号密码>' scripts/rollback.sh v2.4.30

# 只回滚其中一处（版本号写 vX.Y.Z 或 ocr-vX.Y.Z 都行）
NAS_PW='<密码>' scripts/rollback.sh --nas ocr-v2.4.30
GB_PW='<密码>' scripts/rollback.sh --pve v2.4.30
```

- NAS：改镜像标签前先备份 compose，校验 `/api/build` 版本不符会自动还原；
- PVE：从 git tag 用 `git archive` 在临时目录重建二进制，不改当前工作区；
- 两处回滚后都会核对返回的版本号。

## 备份可用性演练

`backup_drill_test.go` 每次 CI 都会跑：造样本账簿 → 导出备份 → 全新目录还原 →
逐字节比对礼金密文，并验证被篡改的备份会被拒绝。本地手动跑：

```bash
go test ./internal/api/ -run TestBackupRestore -v
```

