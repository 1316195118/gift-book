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

安装态 PWA 使用独立的视觉层。`pwa-shell.css` 作为唯一动态入口，依次导入兼容基线、入口样式、结构层和最终视觉层（`mobile-app.css → pwa-entry.css → pwa-v2.css → pwa-desk.css`），最终构图由 `pwa-desk.css` 决定；普通浏览器不加载这套 App 壳。PWA 保留原业务模板、事件、ID、权限和数据流，只替换可见的信息层级与响应式构图。

普通浏览器使用独立叠加层 `browser-ui.css`，所有选择器以 `html:not(.pwa-app-mode)` 限定。首页在已有账簿时先显示本类累计，再进入建账主卡；手机端顶栏在滚动时保持分类、家庭与设置可达。记账页在窄屏优先露出录入，只常驻展示收款码、核对、统计、打印和导出，扫描、大字、设置与锁定收进可展开的“更多账簿工具”；固定快捷条提供录入、礼簿和统计，并在接近确认按钮时自动收起。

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

### Token Architecture

视觉值按三层维护，避免组件样式直接绑定某个颜色或主题：

1. **Primitive**：`tokens.css` 中定义纸、墨、朱砂、赤金及白事墨青等原始值。
2. **Semantic**：`paper / surface / ink / muted / accent / line / danger` 描述用途，由红事、白事、自定义主题分别赋值。
3. **Component**：`pwa-*` 与 `desk-*` 描述 PWA 特定部位，例如纸面、控件阴影、回执墨色和分隔线，并继续引用语义层。

PWA 的 `pwa-entry.css`、`pwa-v2.css`、`pwa-desk.css` 禁止写入裸十六进制、`rgb()` 或 `hsl()` 色值。构建时会检查关键令牌、变量引用完整性和裸色值，确保主题切换只需要改语义层。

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

PWA 的家庭首页不是网页首页的换色版：分类切换使用一枚内嵌式分段控件，正文以一个醒目的“新建账簿”大卡片作为主入口，最近账簿改为一张连续纸面列表；模板选择变为“封面缩略图 + 场景信息”的整行列表，建账页先显示封面回执，再把表单收成单列并使用吸底主按钮。全局设置改用两列 App 分类磁贴：应用、公开入口和数据备份各有清楚的图标与短说明，宽屏入口单独横跨两列；底部“运行版本 / 当前家庭 / 安装形态”状态条补足首屏并避免留下无意义空洞。家庭根页在家庭卡之后显示最多四本最近活动账簿，小屏保留两本，既不暴露家庭内部管理动作，也让单家庭场景下的页面保持完整。普通浏览器继续展示原有的营销说明、横向书架和桌面双栏创建页。

竖屏首屏按“分类与家庭 → 红绸主建账卡 → 最近三本账簿 → 全部账簿入口 → 固定底栏”单向扫描；320px 小屏必须完整显示三本账簿，空间不足时隐藏重复的“全部账簿”行，由底栏承担该入口。较高的手机屏幕显示该行后，内容与底栏之间不再保留无意义空洞。横屏改为两列工作台：左侧放分类、家庭与主建账卡，右侧完整放置三本最近账簿，不通过纵向滚动寻找入口。平板沿用同一工作台秩序，但底栏必须贴齐可视区，不能继承旧样式中的横向位移。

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

账簿底部导航固定为五个等宽目的地，单项触控高度至少 48px；家庭首页固定四个根入口。当前项同时改变文字颜色和图标底，并用 `aria-current` 表达状态；不使用网页式下划线。顶部栏提供家庭首页、账簿切换和更多工具，其中账簿名可换行且不截断。

### Settings Cards

账簿设置总览只放四个当前账簿入口：账簿资料、语音与反馈、宾客入口、现场与数据。分类卡使用双列紧凑布局，点击后进入独立设置子页，再显示表单或动作；不再把全部分组纵向堆在总览页。家庭管理位于底部“家庭”页的“管理”子页；全局“设置”只保留首页分类、本机与程序、公开访问域名、备份健康、家庭备份和整站备份，并使用与账簿设置一致的分类磁贴，而不是后台表单式长列表。家庭页顶部延续既有的“全部家庭 + 四项统计”结构，不随下方列表或管理子页改版；每个家庭占一整行，卡片高度保持紧凑，家庭根页不产生纵向滚动。进入某张家庭卡后才显示“管理员密码、回收站、访问码、资料设置”。多家庭、整站与家庭备份、归档、审计、管理员密码和退出管理员仍完整保留在家庭管理子页，不能因精简首页而消失。

最近账簿是一张连续纸面列表，不拆成三张互相竞争的卡片：账簿编号固定在右上角，标题最多两行，日期和备注使用 12.5px 次级层级；金额和人数保持独立上下两行，在最窄的 320px 视口也不截断。主导航分类使用分段控件，选中态由独立表面和轻阴影表达。首页红卡使用朱砂实色、赤金内框和低对比度分类印记，形成单一主视觉；“使用说明”是标题行内的圆形图标按钮，不跨两行文字悬空。

记账页不重复顶栏已经展示的“事项、日期、地点”；最近一笔摘要控制在约 120–130px，姓名、电话、收款方式和备注均留在摘要中。常用金额在手机宽度下排成 2×2 的大触控目标，平板恢复一行四枚；最窄的 320px 才把姓名与金额改为单列。主表单是一张连续纸面，字段按细分隔线分组，姓名和金额输入不再各自套一层卡片；只有常用金额、收款方式和展开字段使用原生控件底，避免卡片层层嵌套。

### Action Sheet

现场工具使用底部动作面板，保留收款码、核对、统计、打印、导出、扫码、档案、大字、账簿设置和锁定十项。面板具备对话框语义、焦点循环、Esc 关闭和背景遮罩。

## Do's and Don'ts

### Do:

- **Do** 保持五个账簿主导航目的地、四个家庭根入口和独立设置页。
- **Do** 为触控目标保留至少 44×44px，为输入框保留至少 16px 字号。
- **Do** 使用系统字体并让红事、白事的主题变量驱动全部语义色。
- **Do** 在普通浏览器与安装后的 PWA 之间保持结构和资源加载隔离。
- **Do** 把普通浏览器的视觉与响应式修正集中在 `browser-ui.css`，避免影响安装态 PWA。
- **Do** 把安装态布局集中在 `pwa-desk.css`，用清楚的选择器和媒体查询修正冲突，不再向旧样式末尾继续追加补丁。
- **Do** 让 PWA 组件样式只消费 `pwa-* / desk-*` 组件令牌，主题颜色由语义层传导。
- **Do** 让 PWA 的家庭选择、管理员验证和账簿操作都延续同一套主屏 App 语汇。

### Don't:

- **Don't** 把桌面双栏压缩后加一条底栏冒充 App。
- **Don't** 把低频功能从 App 删除；应收纳到设置页或现场工具面板并保持可发现。
- **Don't** 再用同一视觉权重的卡片堆满首屏，主提交与次要工具必须分层。
- **Don't** 打包来源不明或许可证不清晰的字体；当前只允许系统字体回退。
