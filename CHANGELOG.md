# 更新日志（Changelog）

本文件记录 **Teriri Custom Style** 独立 VS Code 扩展的重要变更。版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### 新增独立标题栏模块、浮层补齐与空心框光标/面板修复

- **新增第 15 个独立样式模块 `teririStyle.modules.titleBar`（顶部自定义标题栏）**
  - 在 `package.json`、`src/types.ts`、`src/config/defaults.ts`、`src/config/parser.ts`、`src/config/profile.ts`、`src/config/presets.ts`（5 套预设与 `MODULE_METADATA`）、`src/ui/copy.ts` 与 `src/styles/generator.ts` 中贯通 `teririStyle.modules.titleBar`（默认开启，应用级作用域，兼容旧版 14 模块配置档案平滑回退）。
  - 在 `src/styles/modules/variables.ts` 中新增 `--teriri-titlebar-bg`（支持深浅色主题动态派生及 `.hc-black`/`.hc-light` 高对比度不透明回退），并新增 `src/styles/modules/titleBar.ts` 覆盖 `.part.titlebar`、`.menubar-menu-button`、`.layout-controls-container` 与 `.command-center`，完整保留窗口拖拽语义（`-webkit-app-region`）与窗口控制按钮热区，同时在 `src/styles/modules/reducedMotion.ts` 中按模块开关动态注册标题栏动效选择器。
- **补齐代码操作浮层（`.action-widget`）与内联对话浮层（`.inline-chat-widget`）样式**
  - 在 `src/styles/modules/overlays.ts` 中为 `.action-widget` 补充单层毛玻璃、圆角、边框、阴影与入场动效，并同步在外层 `.context-view` 排除 `.action-widget` 以消除双层毛玻璃叠加；保持 `src/styles/modules/scrollbar.ts` 中 `.action-widget .monaco-list-row` 排除规则。
  - 在 `src/styles/modules/commandPalette.ts` 中为 `.monaco-editor .inline-chat-widget` 与 `.monaco-editor .zone-widget .inline-chat:not(:has(.inline-chat-widget))` 补充一致的单层毛玻璃与入场动效，并同步接入 `prefers-reduced-motion` 无障碍降级。
- **修复 `block-outline` 空心框光标内容遮挡**
  - 在 `src/styles/modules/cursor.ts` 中将 `solid` 与 `rainbow` 模式的不透明背景填充限定至 `:not(.cursor-block-outline-style) > div.cursor`，对 `.cursor-block-outline-style > div.cursor` 显式保持 `background: transparent !important` 并仅着色边框；在 `cursor.glow` 的 `::after` 伪元素中显式声明 `background: transparent !important`，确保空心框光标内字符始终清晰可读。
- **补齐快捷控制面板光标宽度与光晕配置入口**
  - 在 `src/ui/controlPanelModel.ts` 与 `src/ui/controlPanel.ts` 中扩展光标子菜单，新增光标宽度（1–8px，含推荐档位与合法性校验）及光标光晕一键开关入口，并同步丰富主菜单光标摘要展示。

### 配置档案对称校验与外部 CSS 监听加固

- **配置档案前置类型校验、对称路径选择与差异确认**
  - 在 `src/config/profile.ts` 中为所有已知配置键补充前置类型与枚举校验（布尔值、有限数值、合法枚举、非空 `cursor.color` 与字符串），非法值不再经 `parseConfig` 静默回退为 `DEFAULT_CONFIG` 覆写现有配置，而是保留 `baseConfig` 原值并记入 `invalidKeys`。
  - `ParsedProfileResult` 改为仅将与 `baseConfig` 存在真实差异的合法键纳入 `settingsToApply` 与 `changedKeys`，并新增 `inspectProfileJson` 预检档案中的非空外部 CSS 路径；保持 `schemaVersion: 1` 向后兼容与 `workbenchHtmlPath` 强制排除。
  - 改造 `importProfileFlow`：检测到档案含非空外部 CSS 路径时弹出与导出对称的 QuickPick 选项（默认跳过）；写入前展示模态差异确认弹窗（列出实际变更项数、是否涉及内联自定义 CSS 片段或外部自定义 CSS 路径及跳过/无效配置摘要）；变更数为 0 时直接提示已一致并跳过写入；确认后仅增量写入变更键并汇报真实变更数。
- **外部 CSS 多窗口聚焦守卫、统一路径校验与符号链接监听恢复**
  - 在 `src/config/autoSync.ts` 抽取纯函数守卫 `shouldTriggerCustomCssSync` 并在 `StyleService.handleCustomCssFileChange` 中接入 `vscode.window.state.focused` 校验，确保多窗口同时打开时仅聚焦窗口触发防抖同步与重载提示。
  - 新增共享路径解析与校验模块 `src/styles/customCssPath.ts`，供 `generateCss` 与 `CustomCssWatcher` 共用：拒绝非绝对且非 `~/` 开头的相对路径，通过 `fs.statSync` 提前拦截目录路径防止触发原始 `EISDIR` 并输出清晰中文告警。
  - `CustomCssWatcher` 通过 `fs.realpathSync` 解析符号链接真实目标并监听真实父目录与文件名；维护 `idle`/`watching`/`retrying`/`error` 健康状态与最近错误记录，支持带指数退避间隔与重试上限的延迟恢复，在 `stop()`/`dispose()` 时彻底释放全部定时器与 `FSWatcher` 句柄；替换 `StyleService` 中的空 `onError` 回调。
- **诊断面板外部 CSS 可观测性、回归测试与文档同步**
  - 在 `StyleService` 新增 `inspectCustomCssStatus` 快照查询接口，并在诊断面板（`buildDiagnosticsMenuItems`）展示外部自定义 CSS 的解析路径、符号链接真实目标、文件可读性、监听健康态及最近异常原因。
  - 补全 `profile`、`copyAndControlPanel`、`autoSync`、`customCssWatcher` 与 `cssGenerator` 回归测试，并同步更新 `README.md` 与 `CHANGELOG.md`。

### 注入安全、状态对齐、平台发布与质量门禁（P2 批次 1）

- **目录级权限指引、原子写入与多窗口同步保护**
  - 首次创建 `.teriri-backup` 或临时文件失败时将已存在的 `targetPath` 传入 `classifyFsError`，并补齐 macOS / Linux 父目录级权限修复命令（`buildPermissionGuidance`）。
  - 为 `applyCssToFile` / `restoreFile` 增加内容无变更短路（返回 `action: 'noop'`）、空内容写备份保护、同目录临时文件 + `fs.renameSync` 原子写入（含状态文件与异常临时文件清理）以及基于独占锁文件（含过期锁回收）的跨进程互斥。
  - `shouldTriggerAutoApply` 增加 `isWindowFocused` 参数，`StyleService` 在非聚焦后台窗口跳过自动写盘；`applyCurrentStyle` 针对 `noop` 自动同步静默返回、手动命令仅非阻塞提示无需重载。
- **实际注入状态展示对齐、应用级配置作用域与空数值校验**
  - `StatusBarState` 新增 `'notInjected'` 状态：当 `config.enabled` 为 `true` 但尚未注入或未探测到 `workbench.html` 时展示 `$(warning) Teriri: 未注入` 与告警背景色；控制面板主开关与 `StyleService.toggleEnabled` 结合实际注入快照判定，避免未注入时误触发禁用还原。
  - 为 `package.json` 中全部 38 个 `teririStyle.*` 配置项统一补充 `"scope": "application"`，消除 `.vscode/settings.json` 工作区配置遮蔽全局写入的问题。
  - 提取纯函数数值校验器 `validateNumberInput`（`src/ui/inputValidation.ts`），先拦截空字符串与纯空白输入，防止下限为 `0` 的配置被误清零。
- **Linux Windsurf 自动探测与 Open VSX 发布链路修复**
  - 在 `getStandardInstallRoots` 的 Linux 候选路径中补充 `/usr/share/windsurf`、`/opt/windsurf` 与 `~/.local/share/windsurf`，同步更新 `package.json` 的 `teririStyle.workbenchHtmlPath` 描述。
  - 在 `devDependencies` 中添加 `ovsx` 并同步更新 `package-lock.json`，确保 `npm ci` 后 `npm run publish:ovsx` 开箱可用；同步更新 `README.md` 版本占位符与发版归档说明。
- **生产构建压缩、零依赖回归测试与 CI/自动合入门禁对齐**
  - 改造 `esbuild.config.mjs` 区分开发构建（`sourcemap: true, minify: false`）与生产构建（`npm run build:prod` 及 `vscode:prepublish`：`minify: true, sourcemap: false`），消除发布包中失效 `sourceMappingURL`。
  - `npm run typecheck` 同时覆盖 `tsconfig.json` 与 `tsconfig.test.json`（恢复 `noUnusedLocals` / `noUnusedParameters`）；`npm test` 编译前通过跨平台脚本自动清理 `out-test/`。
  - 新增 `npm run lint` 与 `npm run verify:vsix` 跨平台零依赖校验脚本，补充 CSS 语法结构/关键帧/合成层安全、`legacyAssets.ts` 5 个加载函数、`package.json` 与 `DEFAULT_CONFIG` 双向 Schema 一致性等回归测试，并对齐 `.github/workflows/ci.yml`、`.github/workflows/auto-merge.yml` 与 `.vscode/tasks.json`。

### 稳定性与可读性修复（P1）

- **升级后备份还原保护与起止标记顺序校验**
  - 修正 `isHtmlPatched` 使用 `indexOf` 严格校验结束标记位于开始标记之后，避免倒序或畸形标记误判。
  - 调整 `restoreFile` 在写回备份前先读取目标文件并校验注入状态：当目标文件已为纯净状态（如 VS Code 自动升级替换后的新版 `workbench.html`）时，禁止用旧版 `.teriri-backup` 覆写宿主文件，仅清理陈旧备份与持久化路径记录并返回 `noop`（覆盖手动禁用与卸载钩子 `cleanupAllInjectedFiles`）。
- **重载提示与错误弹窗非阻塞派发**
  - 新增可注入依赖的非阻塞重载策略派发器（`src/services/reloadStrategy.ts`）：`auto` 模式非阻塞提示并立即触发 `workbench.action.reloadWindow`；`none` 模式非阻塞提示并立即返回；`prompt` 模式非阻塞弹出带操作按钮的通知并通过状态位实现并发去重（在 `finally` 可靠复位并捕获异常避免未处理拒绝）。
  - 解除 `StyleService` 中 `applyCurrentStyle`、`disableAndRestore` 与 `executePendingAutoSync`（含 `noop` 通知与 `reportError`）对 `DebouncedTaskRunner` 运行锁的阻塞。
- **复合 CSS 变量在 `.monaco-workbench` 作用域实时求值**
  - 在保留 `:root` 兜底的同时，于 `.monaco-workbench` 作用域同步重声明 6 个复合变量（`--teriri-backdrop`、`--teriri-backdrop-soft`、`--teriri-backdrop-strong`、`--teriri-overlay-border`、`--teriri-overlay-shadow-elevated`、`--teriri-overlay-shadow-subtle`），确保在 `auto` / `dark` / `light` 模式下切换主题类（`.vs`、`.vs-dark`、`.hc-black`、`.hc-light`）时同元素实时重算。
- **收敛默认视觉装饰并补全浅色与高对比度主题可读性防护**
  - 将默认配置、`package.json` 与 `balanced` 预设光标默认值收敛为 `style: 'solid'`、`width: 2`、`glow: false`（`vivid-classic` 预设继续保留彩虹流光与光晕），并收敛 `cursor.glow` 开启时的伪元素光晕强度。
  - 将 `typography.hoverFontFamily` 默认值置为空字符串 `""` 以继承 VS Code 原生字体，非法输入经清洗后安全回退为空字符串。
  - 移除 `div.view-lines.monaco-mouse-cursor-text` 编辑区外阴影；引入主题感知文字发光变量 `--teriri-text-shadow-active`（深色收敛为 `6px` 柔和发光、浅色设为 `none`），替换共享关键帧中的 `0 0 20px` 持久阴影。
  - 在 `auto` / `dark` / `light` 三种模式下均同时输出 `.monaco-workbench.hc-black` 与 `.monaco-workbench.hc-light` 高对比度双向无障碍防护：采用不透明原生背景、归零模糊与投影、直接覆写复合变量为 `none`、保留 `--vscode-contrastBorder` 边框并在高对比度主题下隐藏光标光晕。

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
