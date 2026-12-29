# Teriri Custom Style（VS Code 毛玻璃与非线性动效）

无需依赖第三方 CSS 加载器（如 APC / Custom CSS and JS Loader），开箱即用的独立 VS Code 视觉与交互美化扩展：为编辑器提供**可自由定制的毛玻璃质感、圆角浮层、彩虹流光光标与非线性交互动效**，并内置**一站式快捷控制面板、底部状态栏按钮、5 套实用中文预设方案、15 个独立模块开关、配置变更与外部 CSS 自动防抖联动、标准 JSON 配置档案导入导出**以及**跨平台安全备份与一键还原**能力。

---

## 目录

- [核心特性](#核心特性)
- [效果预览](#效果预览)
- [安装与快速上手](#安装与快速上手)
- [内置预设方案一览](#内置预设方案一览)
- [命令一览](#命令一览)
- [完整配置项说明](#完整配置项说明)
- [权限与常见问题排查](#权限与常见问题排查)
- [本地开发、打包与发布指南](#本地开发打包与发布指南)

---

## 核心特性

- **零外部依赖，独立注入与安全还原**
  - 内置跨平台 `workbench.html`（兼容 `workbench.esm.html`）自动探测引擎，支持 Windows / macOS / Linux 下的 VS Code、VS Code Insiders、VSCodium、Cursor 与 Windsurf。
  - 声明 `extensionKind: ["ui"]`，确保在 Remote SSH / WSL / Dev Containers 等远程开发环境下始终于本地桌面 UI 宿主运行；在浏览器 Web 宿主（如 vscode.dev / Codespaces Web）中自动识别并安全降级，拦截本地注入的同时保留设置查看与 CSS 预览能力。
  - 首次注入及编辑器版本升级覆盖后自动创建纯净备份（`.teriri-backup`）；使用严格顺序校验的起止注释标记实现幂等更新与字节级干净移除，并在编辑器升级后的禁用/卸载场景自动识别新版纯净文件、仅清理陈旧备份而不覆写新版宿主文件。
  - 采用 v2 多编辑器安全卸载记录（按编辑器扩展根目录 `ownerId` 归属隔离），并行安装多款编辑器时卸载其中之一仅清理归属当前编辑器的记录，并仅在目标 `workbench.html` 不再被其他活跃编辑器引用时才执行还原，同时兼容旧版遗留路径记录。
- **便捷交互体验与实时诊断**
  - **快捷控制面板（QuickPick）**：支持子菜单原生返回导航与统一分组对齐，一站式完成启用/禁用切换、预设切换、15 个模块多选开关、**JSON 配置档案导出与导入**、模糊度/不透明度/圆角/动效倍率/标签页动效/光标风格与单色光标颜色、宽度（1–8px）及光晕开关/主题模式，以及二级“更多视觉与动效参数”（亮度、饱和度、缓动曲线、侧边栏 Emoji 指示）、路径诊断与 **CSS 实时预览**。
  - **预览当前生成的 CSS**：无需修改 `workbench.html`，可随时在新标签页查看当前配置与主题状态生成的完整 CSS，头部清晰区分 15 个 UI 区域模块计数与附加样式分段（光标、排版、自定义 CSS）。
  - **底部状态栏一键控制**：实时显示当前状态（`已启用` / `未注入` / `路径异常` / `不支持 Web 宿主` / `已禁用` / `待重载`），路径探测失败时高亮错误背景色，未注入、待重载与不支持 Web 宿主时高亮警告背景色；悬停提示已启用模块数（如 `14/15`）、当前预设与注入状态，点击直接打开控制面板。
  - **配置变更与外部 CSS 自动联动**：修改 `teririStyle.*` 设置或保存 `teririStyle.customCssPath` 指向的外部自定义 CSS 文件（支持绝对路径与 `~/` 主目录路径，自动拦截相对路径与目录路径，解析符号链接真实目标并兼容编辑器原子替换保存）后，仅当前聚焦窗口执行自动防抖（600ms）重新生成并注入样式，避免多窗口并发写锁冲突，并在内容无变更时短路跳过；监听遇到父目录缺失或临时异常时支持指数退避延迟恢复并在诊断面板展示路径解析、可读性与健康态；重载提示与错误弹窗采用非阻塞派发并支持并发弹窗去重；`theme.mode` 为 `auto` 时通过纯 CSS 实时响应主题切换，无需重写 `workbench.html` 或弹窗重载。
- **多主题语义适配、纯合成层性能与无障碍友好**
  - **原生主题与高对比度双向防护**：基于 VS Code 原生语义令牌（`--vscode-editorWidget-background`、`--vscode-menu-background`、`--vscode-widget-border`、`--vscode-contrastBorder` 等）动态派生并在 `.monaco-workbench` 作用域实时重算复合 CSS 变量，完整适配深色（`vs-dark`，低半径柔和文字发光）、浅色（`vs`，亮度收敛至 `<= 105%` 且关闭文字发光晕染）及高对比度（`hc-black` / `hc-light`，在 `auto` / `dark` / `light` 模式下均强制使用不透明原生背景并关闭模糊、投影、文字与光标光晕）主题。
  - **纯合成层动画与低开销默认策略**：核心列表与交互动效优先使用纯合成层属性（`transform` / `opacity`），移除全屏模糊遮罩与非合成层宽度收缩；悬停提示框内置横向防溢出约束（`overflow-wrap: anywhere`）；`teririStyle.modules.windowTransition` 默认关闭以降低窗口缩放时的布局重排开销。
  - **高度可定制与安全校验**：15 个 UI 区域模块可独立开关（含顶部自定义标题栏、底部面板、副侧边栏与模态对话框/Peek 视图，并覆盖代码操作菜单与内联对话浮层），内置 3 套标签页入场动效（`flip` / `scale` / `slide`）、3 种光标风格（`rainbow` / `solid` / `default`，兼容 `block-outline` 空心框光标不遮挡字符），支持 `prefers-reduced-motion` 无障碍降级、CSS 插值安全清洗、内联/外部自定义 CSS 扩展及标准 JSON 配置档案跨设备迁移。

---

## 效果预览

### 1. 主区域

- **切换动画** 🎇：添加非线性进入动画。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%88%87%E6%8D%A2%E5%8A%A8%E7%94%BB.gif" alt="主区域-切换动画" />

- **标签栏动画** 🔮：支持 3D 翻转（`flip`）、缩放弹出（`scale`）、横向滑入（`slide`）三种风格及非线性移动与交互动画。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E6%A0%87%E7%AD%BE%E6%A0%8F%E5%8A%A8%E7%94%BB.gif" alt="主区域-标签栏动画" />

- **代码提示** 🔎：毛玻璃、圆角、排版优化与非线性移动/进入动画。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E4%BB%A3%E7%A0%81%E6%8F%90%E7%A4%BA.gif" alt="主区域-代码提示" />

- **顶部定位导航（面包屑）** 📘：添加进入动画。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E9%A1%B6%E9%83%A8%E5%AE%9A%E4%BD%8D%E5%AF%BC%E8%88%AA.gif" alt="主区域-顶部定位导航" />

- **顶部粘性代码导航（Sticky Scroll）** 🧲：毛玻璃背景、非线性进入与高度平滑过渡。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E9%A1%B6%E9%83%A8%E7%B2%98%E6%80%A7%E4%BB%A3%E7%A0%81%E5%AF%BC%E8%88%AA.gif" alt="主区域-顶部粘性代码导航" />

- **关键字高亮** 💡：可通过 `teririStyle.typography.keywordHighlightSelector` 按当前配色主题自由指定选择器（如 `span.mtk4`、`span.mtk8`）。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%85%B3%E9%94%AE%E5%AD%97%E9%AB%98%E4%BA%AE(mtk4).gif" alt="主区域-关键字高亮" />

- **光标动画** 📍：炫酷 RGB 彩虹流光 / 单色发光光晕，搭配顺滑贝塞尔曲线移动。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%85%89%E6%A0%87%E5%8A%A8%E7%94%BB.gif" alt="主区域-光标动画" />

- **快捷操作窗口** 🛠：毛玻璃圆角与非线性入场交互。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%BF%AB%E6%8D%B7%E6%93%8D%E4%BD%9C%E7%AA%97%E5%8F%A3.gif" alt="主区域-快捷操作窗口" />

- **悬停提示框** 🎈：圆角毛玻璃与非线性移动/入场。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E9%BC%A0%E6%A0%87%E6%82%AC%E5%81%9C%E4%BB%A3%E7%A0%81%E6%8F%90%E7%A4%BA.gif" alt="主区域-鼠标悬停代码提示" />

- **所在行数显眼提示** 🕯：当前行号变大变亮。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E6%89%80%E5%9C%A8%E8%A1%8C%E6%95%B0.gif" alt="主区域-所在行数" />

### 2. 侧边栏与查找替换

- **侧边栏切换动画** 🔮：

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E7%89%87%E5%8C%BA1-%E5%88%87%E6%8D%A2%E5%8A%A8%E7%94%BB.gif" alt="片区1-切换动画" />

- **资源管理器** 🗂：文件列表入场与交互动画、文件状态指示图标。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E7%89%87%E5%8C%BA1-%E8%B5%84%E6%BA%90%E7%AE%A1%E7%90%86%E5%99%A8.gif" alt="片区1-资源管理器" />

- **查找替换** 🔍：平滑弹出与交互过渡。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E7%89%87%E5%8C%BA1-%E6%9F%A5%E6%89%BE%E6%9B%BF%E6%8D%A2.gif" alt="片区1-查找替换" />

### 3. 游离窗口

- **右键菜单** ✨：圆角毛玻璃、入场与悬停交互动效。

  <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E6%B8%B8%E7%A6%BB%E7%AA%97%E5%8F%A3-%E5%8F%B3%E9%94%AE%E8%8F%9C%E5%8D%95.gif" alt="游离窗口-右键菜单" />

---

## 安装与快速上手

### 方式一：从扩展市场安装（发布后）
在 VS Code 扩展面板搜索 **Teriri Custom Style**（或通过 Open VSX 搜索 `teriri.vscode-teriri-custom-style`）并点击安装。

### 方式二：通过 `.vsix` 本地安装包安装
1. 下载或本地构建 `vscode-teriri-custom-style-<version>.vsix`（其中 `<version>` 对应 `package.json` 中的 `version` 字段）。
2. 在 VS Code 扩展视图右上角点击 `...` -> **从 VSIX 安装...**，或执行命令行：
   ```bash
   code --install-extension vscode-teriri-custom-style-<version>.vsix
   ```

### 快速上手
1. **首次启用**：安装完成后，点击底部状态栏的 **`Teriri 样式 · 未注入`** 按钮，或按 `Ctrl+Shift+P`（macOS：`Cmd+Shift+P`）执行 **`Teriri 样式: 启用并应用样式`**，按提示点击 **立即重载窗口** 即可生效。
2. **快捷控制面板**：随时点击状态栏按钮或执行 **`Teriri 样式: 打开快捷控制面板`**，即可在一站式菜单中（所有子菜单均支持左上角返回按钮回到主菜单）：
   - 一键启用/禁用或重新应用样式；
   - 在 5 套内置预设方案间快速切换；
   - 打开多选面板勾选/取消 15 个样式模块；
   - 导出或导入标准 JSON 配置档案，实现同机与跨设备配置迁移（支持对称选择是否包含本地外部 CSS 路径、前置类型校验保留原值、导入前差异确认与增量写入，并始终保护本机 `workbenchHtmlPath`）；
   - 快速微调模糊度、不透明度、圆角、动效倍率、标签页风格、光标风格与单色光标颜色、光标宽度（1–8px）与光晕开关、主题模式，以及“更多视觉与动效参数”中的亮度、饱和度、缓动曲线与侧边栏 Emoji 指示图标；
   - 查看当前探测到的 `workbench.html` 路径、注入状态、备份状态及外部自定义 CSS 路径解析/符号链接真实目标/监听健康态，或一键**预览当前生成的 CSS**。
3. **修改设置自动生效**：默认开启 `teririStyle.autoApplyOnConfigChange`，在 VS Code 设置页面调整任意样式参数后，扩展会自动防抖（600ms）重新生成并注入，再按 `reloadStrategy` 提示重载窗口；切换深浅色或高对比度主题时，`auto` 模式会自动通过纯 CSS 实时生效，无需重载。

> **关于 VS Code“安装似乎已损坏”提示**：由于样式注入修改了 `workbench.html`，VS Code 首次重载后可能会在右下角弹出“您的 Code 安装似乎已损坏”提示，点击该提示的齿轮图标选择“不再显示”即可（本扩展不会修改任何核心业务逻辑，并保留完整纯净备份）。

---

## 内置预设方案一览

执行 **`Teriri 样式: 切换预设方案`** 或在快捷控制面板中选择预设即可一键应用：

| 预设名称 | 适用场景 | 核心参数特点 |
| --- | --- | --- |
| **均衡默认** | 绝大多数日常开发场景（推荐） | 模糊 `12px`、不透明度 `0.2`、圆角 `12px`、流畅缓动 `1.0x`、启用 `14/15` 个模块（默认关闭窗口平滑平移过渡与侧边栏 Emoji 指示）、`2px` 单色光标（默认关闭光晕） |
| **极致毛玻璃** | 追求通透磨砂玻璃视觉层次 | 模糊 `24px`、不透明度 `0.12`、饱和度 `150%`、圆角 `18px`、缩放标签页动效、`3px` 单色发光光标、启用 `14/15` 个模块（关闭窗口平滑平移过渡与侧边栏 Emoji 指示） |
| **轻量极速** | 低配设备或追求极速响应的高频开发 | 模糊 `6px`、不透明度 `0.45`、利落缓动 `0.55x`、启用 `9/15` 个模块（关闭侧边栏、标签页、滚动条、底部面板、副侧边栏与窗口平滑平移过渡）、保留弹窗浮层一致性、原生光标 |
| **静态无动效** | 仅需毛玻璃与排版美化、不希望任何动画 | `motion.enabled = false`、模糊 `12px`、不透明度 `0.25`、圆角 `12px`、启用 `12/15` 个模块（关闭标签页、滚动条与窗口平滑平移过渡）、原生光标 |
| **炫彩经典** | 完整还原原始项目的炫彩与弹性非线性风格 | 彩虹光标 `4px` + 光晕、弹性缓动 `bouncy`、3D 翻转标签页、高饱和毛玻璃（`14px` / `140%`）、全开 `15/15` 个模块与经典侧边栏 Emoji 指示 |

---

## 命令一览

在命令面板（`Ctrl+Shift+P` / `Cmd+Shift+P`）中输入 `Teriri 样式` 即可快速检索全部命令：

| 命令 ID | 命令名称 | 功能说明 |
| --- | --- | --- |
| `teririStyle.openControlPanel` | `Teriri 样式: 打开快捷控制面板` | 打开一站式 QuickPick 控制面板（状态栏点击默认触发） |
| `teririStyle.toggleEnabled` | `Teriri 样式: 一键切换启用/禁用` | 在启用注入与禁用还原之间快速切换 |
| `teririStyle.selectPreset` | `Teriri 样式: 切换预设方案` | 选择并应用 5 套内置中文预设方案 |
| `teririStyle.toggleModules` | `Teriri 样式: 快速开关样式模块` | 多选勾选/取消 15 个 UI 区域的样式模块并立即应用 |
| `teririStyle.enable` | `Teriri 样式: 启用并应用样式` | 强制开启总开关并生成注入样式 |
| `teririStyle.disable` | `Teriri 样式: 禁用并还原原始样式` | 关闭总开关并还原纯净原始 `workbench.html` |
| `teririStyle.reapply` | `Teriri 样式: 重新应用样式` | 按当前配置重新生成并幂等更新注入（编辑器升级后推荐执行） |
| `teririStyle.resetConfig` | `Teriri 样式: 恢复默认配置` | 二次确认后重置全部扩展配置为默认值并重新应用 |
| `teririStyle.openSettings` | `Teriri 样式: 打开扩展设置` | 直接跳转到本扩展的 VS Code 设置面板 |
| `teririStyle.previewCss` | `Teriri 样式: 预览当前生成的 CSS` | 基于当前生效配置与主题状态在新标签页预览完整 CSS（不修改 `workbench.html`，便于排查自定义 CSS 与模块效果） |
| `teririStyle.exportProfile` | `Teriri 样式: 导出配置档案 (JSON)` | 将当前配置导出为带版本字段（`schemaVersion: 1`）的标准 JSON 档案（默认排除本机 `workbenchHtmlPath`） |
| `teririStyle.importProfile` | `Teriri 样式: 导入配置档案 (JSON)` | 从 JSON 配置档案执行前置类型与枚举校验（非法项保留本机原值）、对称选择是否导入外部 CSS 路径、展示差异确认并仅增量写入变更配置（始终保护本机 `workbenchHtmlPath`） |

---

## 完整配置项说明

所有配置项均使用统一前缀 `teririStyle.*`，在 VS Code 设置界面中按以下 6 大分组展示：

### 1. 基础与注入设置

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `teririStyle.enabled` | `boolean` | `true` | 全局总开关：控制是否启用 Teriri 样式与动效（开启自动联动时修改后 600ms 自动应用或还原） |
| `teririStyle.reloadStrategy` | `'prompt' \| 'auto' \| 'none'` | `'prompt'` | 应用或还原后的窗口重载策略：`prompt`（弹窗确认）/ `auto`（自动重载）/ `none`（仅通知） |
| `teririStyle.workbenchHtmlPath` | `string` | `""` | 手动指定 VS Code 安装目录或 `workbench.html`（含 `workbench.esm.html`）完整路径；留空自动探测 |
| `teririStyle.autoApplyOnConfigChange` | `boolean` | `true` | 修改扩展设置后自动防抖（600ms）重新生成并注入样式 |
| `teririStyle.ui.showStatusBar` | `boolean` | `true` | 是否在底部状态栏显示快捷控制按钮 |

### 2. 模块开关（15 个区域模块）

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `teririStyle.modules.glassmorphism` | `boolean` | `true` | 毛玻璃与背景透明基础支持（窗口透明容器、底色统一、基础圆角） |
| `teririStyle.modules.sidebar` | `boolean` | `true` | 侧边栏与资源管理器样式及动效（入场、展开过渡、文件状态图标、扩展列表） |
| `teririStyle.modules.editor` | `boolean` | `true` | 编辑器区域（当前行号放大高亮、粘性代码导航毛玻璃、面包屑、提示灯泡、关键字光效） |
| `teririStyle.modules.tabs` | `boolean` | `true` | 标签页样式与新建/移动/激活/悬停动效 |
| `teririStyle.modules.commandPalette` | `boolean` | `true` | 命令面板、顶部命令中心、查找替换、代码补全、内联对话浮层与悬停提示框 |
| `teririStyle.modules.statusBar` | `boolean` | `true` | 底部状态栏圆角、微透明玻璃质感与状态项交互过渡 |
| `teririStyle.modules.activityBar` | `boolean` | `true` | 活动栏（左/右/顶/底布局）图标过渡、微透明背景、分隔边框与选中高亮动效 |
| `teririStyle.modules.notifications` | `boolean` | `true` | 通知中心与弹出通知毛玻璃背景、圆角及入场动效 |
| `teririStyle.modules.menus` | `boolean` | `true` | 右键菜单、上下文下拉菜单、代码操作菜单（Quick Fix / 重构）与悬停提示框毛玻璃及入场动效 |
| `teririStyle.modules.scrollbar` | `boolean` | `true` | 滚动条圆角外观、列表侧滑入场与聚焦放大过渡动效 |
| `teririStyle.modules.panel` | `boolean` | `true` | 底部面板（终端、输出、问题与调试控制台）四向标题栏圆角、对称分隔边框、微透明表面与标签切换纯合成层动效 |
| `teririStyle.modules.auxiliaryBar` | `boolean` | `true` | 副侧边栏（Chat / 大纲 / 辅助视图）微透明表面、左右停靠对称边框、列表行圆角与标签/视图切换纯合成层动效 |
| `teririStyle.modules.dialogs` | `boolean` | `true` | 模态确认对话框与内联 Peek 视图的毛玻璃质感、圆角阴影与纯合成层入场动画 |
| `teririStyle.modules.titleBar` | `boolean` | `true` | 顶部自定义标题栏微透明表面、分隔边框，以及菜单按钮、布局控件与命令中心的圆角玻璃质感（保留窗口拖拽与控制按钮热区） |
| `teririStyle.modules.windowTransition` | `boolean` | `false` | 窗口分割区域、侧边栏切换与布局调整时的平滑平移过渡动画（默认关闭，开启后在频繁缩放窗口时可能增加布局重排开销） |

### 3. 视觉参数

| 配置项 | 类型 | 默认值 | 范围与说明 |
| --- | --- | --- | --- |
| `teririStyle.visual.blur` | `number` | `12` | 毛玻璃背景模糊半径（`0–40` px） |
| `teririStyle.visual.opacity` | `number` | `0.2` | 浮层与弹窗背景不透明度（`0–1`，`0` 完全透明，`1` 完全不透明） |
| `teririStyle.visual.brightness` | `number` | `120` | 毛玻璃背景亮度百分比（`50–200` %） |
| `teririStyle.visual.saturate` | `number` | `120` | 毛玻璃背景饱和度百分比（`50–250` %） |
| `teririStyle.visual.borderRadius` | `number` | `12` | 弹窗、菜单、提示框与悬停提示框圆角半径（`0–28px`） |
| `teririStyle.visual.listRowBorderRadius` | `number` | `4` | 列表行（资源管理器文件项、命令面板选项等）圆角半径（`0–16` px） |

### 4. 动效参数

| 配置项 | 类型 | 默认值 | 可选值 / 范围与说明 |
| --- | --- | --- | --- |
| `teririStyle.motion.enabled` | `boolean` | `true` | 动效总开关；关闭后禁用全部过渡与关键帧动画 |
| `teririStyle.motion.durationScale` | `number` | `1` | 全局动画时长倍率（`0.2–3`，小于 `1` 更快，大于 `1` 更慢） |
| `teririStyle.motion.baseDuration` | `number` | `300` | 基础动画与窗口过渡参考时长（`50–1000` ms） |
| `teririStyle.motion.easing` | `string` | `'smooth'` | 缓动曲线预设：`smooth`（流畅）/ `bouncy`（弹性）/ `snappy`（利落）/ `linear`（线性） |
| `teririStyle.motion.tabStyle` | `string` | `'flip'` | 新建标签页动效风格：`flip`（3D 翻转）/ `scale`（缩放弹出）/ `slide`（横向滑入） |
| `teririStyle.motion.respectReducedMotion` | `boolean` | `true` | 是否遵循系统“减弱动态效果”（`prefers-reduced-motion: reduce`）无障碍设置 |

### 5. 主题与排版个性化

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `teririStyle.theme.mode` | `'auto' \| 'dark' \| 'light'` | `'auto'` | 毛玻璃与阴影的深浅色及高对比度适配策略（`auto` 通过纯 CSS 随当前 VS Code 主题实时切换，无需重载窗口） |
| `teririStyle.cursor.style` | `'rainbow' \| 'solid' \| 'default'` | `'solid'` | 光标风格：自定义单色光标（默认）/ 彩虹流光 / 原生光标 |
| `teririStyle.cursor.width` | `number` | `2` | 自定义光标宽度（`1–8` px，`default` 模式下不生效） |
| `teririStyle.cursor.glow` | `boolean` | `false` | 是否启用光标柔和发光光晕（默认关闭，`default` 模式下不生效） |
| `teririStyle.cursor.color` | `string` | `'#00e5ff'` | 自定义单色光标颜色（仅 `cursor.style = 'solid'` 时生效） |
| `teririStyle.typography.uiFontFamily` | `string` | `""` | 自定义 VS Code 主界面字体族；留空保持系统默认 |
| `teririStyle.typography.hoverFontFamily` | `string` | `""` | 代码悬停提示框字体族；默认留空以继承 VS Code 原生字体 |
| `teririStyle.typography.keywordHighlightSelector` | `string` | `'span.mtk8'` | 关键字高亮光效 Token 选择器；留空可禁用关键字光效 |
| `teririStyle.sidebar.showEmojiIndicator` | `boolean` | `false` | 是否在资源管理器选中或悬停文件项右侧显示经典 Emoji 指示图标（🔍 / 👈）；默认关闭以保持文件树简洁对齐 |

### 6. 自定义扩展 CSS

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `teririStyle.customCss` | `string` | `""` | 直接追加在生成样式末尾的内联 CSS 片段 |
| `teririStyle.customCssPath` | `string` | `""` | 外部自定义 CSS 文件路径（仅支持绝对路径或以 `~/` 开头的用户目录路径，自动拦截相对路径与目录路径并解析符号链接真实目标）；开启 `autoApplyOnConfigChange` 后保存文件由聚焦窗口自动防抖联动重注入，并可在诊断面板查看健康态 |

---

## 权限与常见问题排查

### 1. 写入 `workbench.html` 时提示权限不足（`EACCES` / `EPERM`）

当编辑器安装在系统受保护目录时，普通用户可能无写入权限，可按操作系统处理：

- **Windows**
  - 右键 VS Code 快捷方式选择 **以管理员身份运行**，执行一次应用后再正常使用；
  - 或将 VS Code 改用 **User Installer（用户版）** 安装至 `%LOCALAPPDATA%\Programs\Microsoft VS Code`（默认当前用户可写，无需管理员权限）。
- **macOS**
  - 为当前用户授予安装目录写权限（以标准 VS Code 为例）：
    ```bash
    sudo chown -R "$(whoami)" "/Applications/Visual Studio Code.app/Contents/Resources/app/out/vs/code"
    ```
- **Linux**
  - 为 `workbench` 目录授予当前用户写权限（以 Debian/Ubuntu 的 `/usr/share/code` 为例）：
    ```bash
    sudo chown -R "$(whoami)" /usr/share/code/resources/app/out/vs/code
    ```
  - **注意 Snap / Flatpak 只读沙箱**：Snap（`/snap/code/...`）挂载为只读文件系统（`EROFS`），无法直接修改内部 HTML；建议改用官方 `.deb` / `.rpm` / `.tar.gz` 包安装。

### 2. VS Code 版本升级后样式失效
VS Code 升级时会用新版纯净文件覆盖 `workbench.html`。升级完成后：
- 若继续使用：点击状态栏按钮或执行 **`Teriri 样式: 重新应用样式`**，扩展会自动将新版纯净文件刷新为新备份并重新注入；
- 若选择禁用或卸载：扩展在还原前会先校验目标文件注入状态，识别到新版纯净文件后不会用旧版 `.teriri-backup` 覆写宿主文件，仅自动清理陈旧备份与状态记录。

### 3. 便携版、自定义目录或 Cursor / VSCodium / Insiders 未被自动识别
在设置中配置 `teririStyle.workbenchHtmlPath`，可直接填写：
- 编辑器安装根目录（如 `/opt/cursor` 或 `D:\Apps\VSCode-Portable`），扩展会自动向下探测 `workbench.esm.html` / `workbench.html`；
- 或直接填写目标 `workbench.html` / `workbench.esm.html` 的完整文件路径。

可随时在快捷控制面板中点击 **`查看 workbench.html 路径与注入状态`** 核实当前命中路径。

### 4. 如何彻底还原与卸载
- **临时关闭**：执行 **`Teriri 样式: 禁用并还原原始样式`**，扩展会优先从 `.teriri-backup` 恢复原始文件并清理备份，即使备份缺失也能通过注释标记字节级干净移除。
- **卸载扩展**：卸载时会自动触发 `vscode:uninstall` 钩子脚本，基于 v2 多编辑器归属记录仅清理归属当前编辑器的注入记录，并仅在目标 `workbench.html` 不再被其他活跃编辑器引用时执行安全还原与备份清理（兼容旧版遗留路径记录）。

---

## 本地开发、打包与发布指南

### 环境要求
- Node.js `>= 18.x`
- VS Code `>= 1.85.0`

### 常用开发命令
```bash
# 安装依赖
npm install

# 静态规范与运行时 CSS 资产检查
npm run lint

# TypeScript 严格模式类型检查（同时覆盖 src/ 与 test/）
npm run typecheck

# 开发模式构建（保留 sourcemap，未压缩，便于调试）
npm run build

# 生产模式构建（启用代码压缩并关闭 sourcemap）
npm run build:prod

# 监听源码变更自动增量构建
npm run watch

# 运行全部单元测试（自动清理 out-test/ 后使用 Node.js 内置 node:test 执行）
npm test

# 打包为 .vsix 安装包（自动触发生产构建）
npm run package

# 校验 .vsix 产物完整性（确认已压缩、含必需资产且不含 .map / sourceMappingURL）
npm run verify:vsix
```

### 持续集成（CI）与精简打包说明
- **GitHub Actions CI（`.github/workflows/ci.yml` 与 `.github/workflows/auto-merge.yml`）**：每次推送到 `main` 分支或提交 Pull Request 时，统一执行 `npm ci`、`npm run lint`、`npm run typecheck`、`npm run build:prod`、`npm test`、`npm run package` 与 `npm run verify:vsix`，确保静态检查、类型检查、生产压缩构建、单元测试与 VSIX 产物校验全流程通过。
- **VSIX 打包体积精简（`.vscodeignore`）**：内置样式已全面内聚为按 UI 域拆分的 TypeScript 模块（`src/styles/modules/`），运行时零外置 CSS 文件读取；打包时自动排除源码、测试、开发脚本、sourcemap 与预览 GIF，仅产出精简压缩后的扩展主 bundle 与卸载脚本。

### 调试扩展
在 VS Code 中打开本仓库后按 `F5`（已配置 `.vscode/launch.json` 与 `.vscode/tasks.json`），将自动构建并启动 Extension Development Host 窗口进行交互调试。

### 发布到 VS Code Marketplace 与 Open VSX
1. 发版前在 `package.json` 中确认 `publisher` 与 `version` 已更新，并将 `CHANGELOG.md` 中 `## [Unreleased]` 下的未发布条目归档至对应目标版本号。
2. 登录并发布到 **Visual Studio Marketplace**：
   ```bash
   npx vsce login <your-publisher-id>
   npm run publish:vsce
   ```
3. 发布到 **Open VSX Registry**（供 VSCodium / Cursor / Windsurf 等用户安装；`npm run publish:ovsx` 直接调用项目本地 `devDependencies` 安装的 `ovsx` 工具，执行 `npm ci` 后即可开箱使用）：
   ```bash
   npx ovsx publish -p <your-open-vsx-token>
   # 或在已配置 OVSX_PAT 环境变量时直接执行
   npm run publish:ovsx
   ```

---

## 许可协议

本项目基于 [ISC License](./LICENSE) 开源。全部内置样式与动效已内聚至 `src/styles/modules/` 模块化生成器并原生基于 `--teriri-*` CSS 变量驱动。
