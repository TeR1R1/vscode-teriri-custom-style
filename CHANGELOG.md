# 更新日志（Changelog）

本文件记录 **Teriri Custom Style** 独立 VS Code 扩展的重要变更。版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### 新增功能（P2）

- **CSS 实时预览诊断命令（`teririStyle.previewCss`）**
  - 新增命令 **`Teriri 样式: 预览当前生成的 CSS`**，并接入快捷控制面板（「维护与诊断」分组）与诊断面板。
  - 基于当前生效配置与主题状态实时生成带诊断元信息（全局开关、主题适配、已启用模块与告警提示）的完整 CSS，并在新编辑器标签页中打开预览，无需修改 `workbench.html`。
- **完整 GitHub Actions CI 流水线**
  - 新增 `.github/workflows/ci.yml`，在 `push` 至 `main` 与 `pull_request` 时自动执行 `npm ci`、`npm run typecheck`、`npm run build`、`npm test` 与 `npm run package` 打包校验。

### 优化与文档同步（P2）

- **精简 `.vscodeignore` 打包体积**
  - 排除运行时不再引用的旧单体资产文件（`Style/teriri-style.css` 与 `Animate/teriri-animate.css`），保留所有模块化运行时资产（`Style/Active/index.css`、`Animate/Tabs/*.css`、`Animate/Active/index.css`、`Animate/Scrolling/index.css`、`Animate/Misc/index.css`），缩小 `.vsix` 安装包体积。
- **全量同步中文文档**
  - 同步更新 `README.md` 与 `CHANGELOG.md`，确保命令表、配置项表、默认值、预设说明、多主题与纯合成层性能特性及 CI/打包指引与最新代码保持 100% 一致。

### 修复、性能优化与多主题重构（P1 / PR #4）

- **核心交互与布局修复**
  - 修复三套标签页动效（`flip` / `scale` / `slide`）在原生 `.tabs-container > .tab` 上的选择器绑定，补全 `.moveLeft` 动效并清理冗余关键帧。
  - 为悬停提示窗（`.monaco-hover`）补充横向防溢出约束（`max-width: min(80vw, 720px)` 与 `overflow-wrap: anywhere`），防止长内容撑破视口。
- **高频渲染性能优化**
  - 移除命令面板伪元素全屏 `210vw/210vh` 的 `filter: blur` 遮罩、列表项非合成层 `width: 97%/98%` 收缩以及低效 `:has(iframe)` 选择器，改用纯合成层（`transform` / `opacity`）动画。
  - 将 `teririStyle.modules.windowTransition` 默认值调整为 `false`，降低频繁缩放窗口时的布局重排开销（并在「炫彩经典」预设中保留开启）。
- **多主题令牌重构与高对比度支持**
  - 基于 VS Code 原生语义变量（`--vscode-editorWidget-background`、`--vscode-menu-background`、`--vscode-widget-border`、`--vscode-contrastBorder` 等）动态派生毛玻璃与边框变量，完整适配浅色（`vs`，亮度收敛至 `<= 105%`）、深色（`vs-dark`）及高对比度（`hc-black` / `hc-light`）主题。
  - 移除关键字高亮硬编码亮黄色 `#fede5d`，改用 `currentColor`；`theme.mode` 为 `auto` 时通过纯 CSS 实时响应主题切换，无需重写 `workbench.html` 或弹窗重载。
- **个性化开关与配置安全清洗**
  - 新增 `teririStyle.sidebar.showEmojiIndicator`（默认 `false`）并在快捷控制面板中提供切换入口，默认保持文件树简洁对齐，开启后恢复经典 Emoji 指示图标（🔍 / 👈）。
  - 新增 CSS 插值配置清洗器（`src/styles/sanitizer.ts`），对自定义颜色、字体族与 Token 选择器过滤非法注入字符并回退至安全默认值。

---

## [1.0.0] - 2026-12-26

正式从纯 CSS/SCSS 片段仓库升级为开箱即用的独立 VS Code 扩展！

### 新增功能

- **独立扩展工程与安全注入引擎**
  - 完整 TypeScript 扩展工程（`esbuild` 构建 `dist/extension.js` 与 `dist/uninstall.js`），无需依赖任何第三方 CSS 加载器。
  - 跨平台 `workbench.html` / `workbench.esm.html` 自动探测引擎，支持 Windows / macOS / Linux 及 VS Code / Insiders / VSCodium / Cursor / Windsurf，并支持自定义安装目录或文件路径。
  - 幂等 HTML 注释标记注入与字节级干净移除、安全转义 `</style>`、完整保留 CRLF/LF 换行符。
  - 首次注入及编辑器版本升级覆盖后自动维护纯净备份（`.teriri-backup`），并在卸载扩展时通过 `vscode:uninstall` 自动还原清理；遇到权限异常提供分平台中文修复指引。
- **完整中文配置体系（6 大分组，统一前缀 `teririStyle.*`）**
  - 基础与注入设置：全局总开关、重载策略（`prompt` / `auto` / `none`）、自定义路径、配置变更自动联动开关、状态栏显隐开关。
  - 11 个独立 UI 区域模块开关：毛玻璃、侧边栏、编辑器、标签页、命令面板、状态栏、活动栏、通知中心、右键菜单、滚动条与列表、窗口平滑过渡。
  - 视觉参数（模糊度、不透明度、亮度、饱和度、浮层圆角、列表行圆角）、动效参数（总开关、时长倍率、基础时长、4 种缓动曲线、3 种标签页入场风格、`prefers-reduced-motion` 无障碍适配）、主题与排版个性化（深浅色自适应、3 种光标风格与光晕、主界面/悬停字体、关键字高亮选择器）以及内联/外部自定义 CSS。
- **交互式快捷控制面板与向导（QuickPick）**
  - 新增 `teririStyle.openControlPanel` 一站式快捷控制面板，分组提供一键开关、预设切换、11 模块多选开关、常用视觉与动效参数快捷微调（含推荐档位与自定义数值输入）、打开设置、恢复默认配置及注入路径/状态诊断。
  - 新增 `teririStyle.toggleEnabled`、`teririStyle.selectPreset`、`teririStyle.toggleModules`、`teririStyle.resetConfig`、`teririStyle.openSettings` 快捷命令。
  - 内置 5 套实用中文预设方案：**均衡默认**、**极致毛玻璃**、**轻量极速**、**静态无动效**、**炫彩经典**。
- **状态栏一键控制与配置自动联动**
  - 启动自动激活（`onStartupFinished`），底部状态栏实时显示 `已启用` / `已禁用` / `待重载` 状态，Tooltip 展示已启用模块数量、当前预设与注入状态，点击一键打开控制面板。
  - 监听 `teririStyle.*` 配置变更与活动颜色主题变化，提供 600ms 防抖自动应用/还原与嵌套重入保护，避免批量修改配置时重复弹窗。
- **完整中文文档与单元测试**
  - 重构 `README.md` 为面向独立扩展的完整中文使用、配置、排查与发布文档，并保留全部效果预览 GIF。
  - 补充覆盖配置解析、预设方案、CSS 生成、HTML 幂等与 CRLF 替换、文件备份还原、路径探测、防抖联动与状态栏视图模型的完整单元测试套件。

---

## 历史记录（纯 CSS 片段时期）

### 2024-07-09
- 代码提示框：添加圆角与毛玻璃效果，添加非线性交互动画与移动过渡。
- 初始化远程仓库。
