---
name: Gift Book 电子礼簿
description: 朱砂与宣纸构成的家庭礼簿现场操作台
colors:
  primary: "#ab2b21"
  primary-hover: "#93211a"
  primary-press: "#7b1712"
  primary-soft: "#f9e8e6"
  paper: "#faf4e9"
  paper-deep: "#f2e6d0"
  surface: "#fffdf7"
  surface-sunken: "#f3ebda"
  ink: "#241c14"
  ink-secondary: "#4d4134"
  muted: "#6e604e"
  line: "#e4d5bb"
  line-strong: "#cfbc99"
  gold: "#b0873d"
  gold-soft: "#f4e4c0"
  solemn-accent: "#33475a"
  success: "#3d6b4f"
  warning: "#8a6118"
  danger: "#93362a"
typography:
  display:
    fontFamily: '"Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", "STSong", serif'
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "0.04em"
  headline:
    fontFamily: '"Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", "STSong", serif'
    fontSize: "25px"
    fontWeight: 650
    lineHeight: 1.3
  title:
    fontFamily: '-apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif'
    fontSize: "15px"
    fontWeight: 650
    lineHeight: 1.4
  body:
    fontFamily: '-apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: '-apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif'
    fontSize: "11.5px"
    fontWeight: 600
    lineHeight: 1.35
rounded:
  xs: "3px"
  sm: "5px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "12px 18px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
  settings-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "12px 14px"
    width: "100%"
  search-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 14px"
    height: "48px"
  app-navigation:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    height: "66px"
---

# Design System: Gift Book 电子礼簿

## Overview

**Creative North Star: “随身账房”**

Gift Book 把传统礼簿的秩序带进手机，但不模拟一本缩小后的纸书。安装后的 PWA 是五目的地现场操作台：录入、查询、账页、统计和设置彼此独立，低频动作收进可关闭的现场工具面板；家庭首页另以首页、账簿、家庭、设置四个根入口组织家庭与账簿。视觉上保留朱砂、赤金、宣纸与墨色，交互上服从 iOS 与 Material 的共同常识。

红事使用暖纸、朱砂和金色；白事切换为冷灰、墨青与素银。主题变化改变颜色与纹样，不改变导航位置、字段顺序或操作方式。所有界面只使用系统字体，不打包第三方字体文件。

**Key Characteristics:**

- 五个稳定账簿目的地与四个家庭根入口，一屏只承担一个主任务。
- 44px 以上触控目标、安全区留白和清晰键盘焦点。
- 纸张质感来自色阶、细线和轻纹理，不依赖厚重阴影。
- 设置按对象分组，低频现场动作保留在独立工具面板。

## Colors

色彩以宣纸为底、墨色承载信息，朱砂只标记当前动作和关键状态；白事将所有暖色语义替换为墨青与冷灰。

### Primary

- **朱砂印色**：用于主按钮、当前导航项、关键数字和印章字标，避免大面积铺底。
- **朱砂深压**：用于悬停与按下反馈，保持同一色相。
- **浅朱砂**：用于选中背景、提示和风险较低的状态承载。

### Secondary

- **赤金线色**：用于传统账簿的细界栏、封面装饰和次级强调，不作为正文颜色。
- **素银墨青**：白事主题的主色，替代朱砂但保持相同对比度与操作层级。

### Neutral

- **宣纸底**与**浮层纸**：页面与输入、设置列表、底部导航的主要表面。
- **正文墨**、**次级墨**与**弱化墨**：按信息层级递减，弱化文字仍满足正文对比度。
- **界栏灰褐**：用于分组、列表分隔与控件边界，不制造“幽灵卡片”。

**The Ink-and-Seal Rule.** 朱砂是印，不是墙；单一屏幕上的高饱和主色应集中在动作和当前状态。

## Typography

**Display Font:** Source Han Serif SC / Songti SC 系统回退<br>
**Body Font:** 平台系统无衬线字体<br>
**Label/Mono Font:** 平台系统无衬线字体；数字启用等宽数字特性

**Character:** 标题借宋体建立账簿气质，表单、设置和导航使用系统无衬线字体保证高密度阅读与输入效率。

### Hierarchy

- **Display**（650，28px，1.2）：独立页面标题，仅用于“设置”“查询”“账页”等目的地。
- **Headline**（650，25px）：账簿主标题和关键金额。
- **Title**（650，15–17px）：按钮、设置项和输入标签。
- **Body**（400，14px，1.55）：表单、说明与明细；长文控制在 65–75ch。
- **Label**（600，11–12px）：导航文字、分组名和辅助状态。

**The Input-Size Rule.** 移动端输入控件字号不得小于 16px，避免 iOS 聚焦时自动放大。

## Layout

PWA 使用最多 1040px 的居中内容列，手机默认 16px 侧边距，平板提升到 24px。顶部栏吸附在安全区下方，底部导航固定并为页面预留高度；两者均吸收 `env(safe-area-inset-*)`。设置页在手机上为单列分组，在宽屏上展开为两列；横屏压缩顶部栏和导航高度，但不移除目的地。

表单遵循“账簿回执 → 姓名 → 金额 → 主提交”的顺序。查询与账页共享同一主体面板，通过目的地切换而不同时堆叠。动作面板最高 540–640px，位于主导航之上，并保留至少 8px 间距。

主屏启动页同样属于 App，而不是普通网页的登录弹窗：顶部显示“电子礼簿 / 随身账房”和“主屏模式”，家庭选择使用整行入口，访问码与主按钮保持在拇指区。iOS 以 `navigator.standalone` 为权威启动信号，Manifest 的 `start_url` 同时携带 `app=pwa` 作为旧版 Safari 的兜底；普通 Safari 标签页不加载这些 App 规则。

PWA 的家庭首页不是网页首页的换色版：分类切换横跨顶栏，正文以一个醒目的“新建账簿”大卡片作为主入口，最近账簿改为紧凑的纵向可读列表；模板选择变为“封面缩略图 + 场景信息”的整行列表，建账页先显示封面回执，再把表单收成单列并使用吸底主按钮。普通浏览器继续展示原有的营销说明、横向书架和桌面双栏创建页。

## Elevation & Depth

系统以色调分层为主、阴影为辅。停靠栏和动作面板使用纸面背景、细边界和较低的柔和投影；输入框与设置列表依靠表面色差而非厚重浮起。焦点与选中状态使用 2px 实色轮廓或浅色底，不制造彩色光晕。

### Shadow Vocabulary

- **轻接触**（`0 1px 2px rgb(60 38 18 / .06)`）：控件静止边界。
- **浮层**（`0 8px 26px rgb(60 38 18 / .08)`）：底部导航、菜单和动作面板。
- **模态**（`0 28px 70px rgb(44 26 12 / .2)`）：需要保护输入焦点的弹窗。

## Shapes

按钮和输入使用 8–12px 圆角，设置列表和主要纸面使用 12–16px 圆角。印章、圆形图标按钮和状态点使用完整圆形。分隔线保持 1px；列表项通过共享边界形成整组，而不是把每一项包装成独立卡片。

## Components

### Buttons

- **Shape:** 圆角矩形（8–12px）或圆形图标按钮。
- **Primary:** 朱砂底与近白文字，最小高度 48px。
- **Hover / Focus:** 悬停进入深朱砂；键盘焦点使用 2px 外轮廓。
- **Secondary / Ghost:** 纸色底、墨色文字与细边界；破坏性动作只在确认和最终按钮使用危险色。

### Chips

- **Style:** 常用金额与筛选使用浅纸底和完整边界。
- **State:** 选中项切换为浅朱砂底、深墨文字，并保留可读的 `aria-pressed` 状态。

### Cards / Containers

- **Corner Style:** 12–16px。
- **Background:** 宣纸、浮层纸或下沉纸色。
- **Shadow Strategy:** 页面卡片默认平放，浮层才使用柔和阴影。
- **Border:** 1px 界栏色，避免边框与大阴影叠加。
- **Internal Padding:** 12–24px，按信息密度分级。

### Inputs / Fields

- **Style:** 浮层纸底、1px 边界、8–12px 圆角，移动端字号至少 16px。
- **Focus:** 边界转为朱砂并显示清晰焦点环。
- **Error / Disabled:** 错误使用危险色和文本说明；禁用保持可辨识但不冒充可操作。

### Navigation

账簿底部导航固定为五个等宽目的地，单项触控高度至少 48px；家庭首页固定四个根入口。当前项同时改变颜色、图标底和 `aria-current`。顶部栏提供家庭首页、账簿切换和更多工具，其中账簿名可换行且不截断。

### Settings Cards

账簿设置总览只放四个当前账簿入口：账簿资料、语音与反馈、宾客入口、现场与数据。分类卡使用双列紧凑布局，点击后进入独立设置子页，再显示表单或动作；不再把全部分组纵向堆在总览页。家庭管理位于底部“家庭”页的“管理”子页；全局“设置”只保留首页分类、本机与程序、公开访问域名、备份健康、家庭备份和整站备份。家庭页顶部延续既有的“全部家庭 + 四项统计”结构，不随下方列表或管理子页改版；下方 1–4 个家庭使用紧凑网格，更多家庭改为单排横向卡片，家庭根页不产生纵向滚动。进入某张家庭卡后才显示“管理员密码、回收站、访问码、资料设置”。多家庭、整站与家庭备份、归档、审计、管理员密码和退出管理员仍完整保留在家庭管理子页，不能因精简首页而消失。

最近账簿使用紧凑卡片：账簿编号固定在卡片右上角，标题最多两行，备注只保留单行摘要；金额和人数使用独立双列整行，在最窄的 320px 视口也不截断。底部导航与页面内容间距保持紧凑，避免菜单下方出现无意义留白。

### Action Sheet

现场工具使用底部动作面板，保留收款码、核对、统计、打印、导出、扫码、档案、大字、账簿设置和锁定十项。面板具备对话框语义、焦点循环、Esc 关闭和背景遮罩。

## Do's and Don'ts

### Do:

- **Do** 保持五个账簿主导航目的地、四个家庭根入口和独立设置页。
- **Do** 为触控目标保留至少 44×44px，为输入框保留至少 16px 字号。
- **Do** 使用系统字体并让红事、白事的主题变量驱动全部语义色。
- **Do** 在普通浏览器与安装后的 PWA 之间保持结构和资源加载隔离。
- **Do** 让 PWA 的家庭选择、管理员验证和账簿操作都延续同一套主屏 App 语汇。

### Don't:

- **Don't** 把桌面双栏压缩后加一条底栏冒充 App。
- **Don't** 把低频功能从 App 删除；应收纳到设置页或现场工具面板并保持可发现。
- **Don't** 再用同一视觉权重的卡片堆满首屏，主提交与次要工具必须分层。
- **Don't** 打包来源不明或许可证不清晰的字体；当前只允许系统字体回退。
