# 更新日志（Changelog）

本文件记录 **Teriri Custom Style** 独立 VS Code 扩展的重要变更。版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### 文档清单对齐、防回归测试强化与自动合入工作流收口

- **对齐文档、清单元数据与现行样式实现**
  - 同步 `package.json`、`src/config/presets.ts` 与 `README.md` 中的 `modules.tabs` 与 `modules.scrollbar` 模块描述，移除已淘汰的“移动”与“聚焦放大”过时表述，改为准确描述新建入场（`flip` / `scale` / `slide`）、激活脉冲、悬停色效及列表侧滑入场与悬停/聚焦水平位移过渡。
  - 在 `README.md` 效果预览章节补充经典预览与默认「均衡默认」预设差异说明，逐条校准 6 处预览图注（包含对照 `src/styles/modules/commandPalette.ts` 准确描述查找替换栏的毛玻璃外观与纯合成层入场动效），并同步目录结构测试文件计数（17 个）。
  - 补齐 `package.json` 中 5 项条件生效配置的生效前置条件与主题降级说明：`teririStyle.cursor.width`（仅作用于线形光标且高对比度不生效）、`teririStyle.cursor.glow`（浅色与高对比度主题自动关闭）、`teririStyle.typography.hoverFontFamily`（依赖 `modules.commandPalette`）、`teririStyle.typography.keywordHighlightSelector`（依赖 `modules.editor` 且浅色与高对比度主题关闭发光）与 `teririStyle.sidebar.showEmojiIndicator`（依赖 `modules.sidebar`）。
- **强化 Schema 与文档一致性自动化防回归测试**
  - 扩展 `test/schemaConsistency.test.ts`：在保持 15 模块 / 43 配置项 / 13 条命令契约的基础上，新增 `README.md` 配置表默认值与数值范围解析比对、13 条命令完整名称（`category: title`）一致性校验、`STYLE_PRESETS[].detail` 的 `X/15` 模块计数自动核对、5 项条件生效配置关键词校验，以及过时动效文案防回流断言。
- **清理自动合入工作流临时自举段**
  - 精简 `.github/workflows/auto-merge.yml`：移除 PR #27 为首次落地 `workflow_run` 临时保留的 `pull_request` 触发器与 `bootstrap-auto-merge` 任务，将 `concurrency.group` 收敛为 `${{ github.workflow }}-${{ github.event.workflow_run.head_branch }}`，完整保留 `auto-merge` 任务的同仓、分支前缀、机器人作者与 `HEAD_SHA` 安全校验。

### CSS 质量门禁、AST 静态检查、VSIX 校验与 CI/自动合入加固（PR #27）

- **CSS 质量门禁与 AST 静态检查增强**
  - 强化 `test/cssQuality.test.ts` 的词法级 CSS 质量门禁，覆盖选择器、合成层属性、包含块隔离、多主题语义变量与无障碍降级约束。
  - 扩展 `scripts/lint.mjs` 与 `test/lint.test.ts` 的 TypeScript AST 静态规范检查，并强化 `scripts/verify-vsix.mjs` 与 `.vscodeignore` 对生产 VSIX 产物完整性与精简度的校验。
- **CI 与自动合入流水线串联**
  - 将 `.github/workflows/auto-merge.yml` 改造为基于 `workflow_run`（监听 `workflows: ["CI"]`）的串联自动合入机制，并补充 `HEAD_SHA` 一致性、非草稿状态与机器人身份校验，同步优化 `.github/workflows/ci.yml` 并发控制策略。

### 状态栏异常优先级、控制面板错误隔离、光标原子批写与外部自定义 CSS 快捷工作流（PR #26）

- **状态栏优先级、待重载语义文案与全局集中式文案源对齐**
  - 在 `src/ui/statusBarModel.ts` 中将路径异常（`config.enabled && !snapshot.resolved`）提升至 `pendingReload` 之前，确保路径失效不被待重载态掩盖；并在 `pendingReload` 悬停提示中按启用与注入快照区分“样式已还原”“样式已写入”与“样式变更已提交”。
  - 消除 `src/styles/customCssPath.ts` 与 `src/styles/generator.ts` 中外部自定义 CSS 缺失/不可读告警的重复路径拼接；在 `buildPreviewCssDocument` 中通过 `THEME_MODE_OPTIONS` 与 `DETECTED_COLOR_THEME_LABELS` 统一输出中文主题标签；在 `src/config/profile.ts` 复用 `BRAND_SHORT_NAME`、在 `src/services/reloadStrategy.ts` 复用 `BUTTON_LABELS`。
- **控制面板异常入口路由修正与逐项错误隔离**
  - 在 `src/ui/controlPanelModel.ts` 中修正 `buildMainMenuItems` 顶部状态项路由：处于 `isUnsupportedHost` 或 `isPathError` 状态时统一指向 `actionId: 'showDiagnostics'`；新增编译期穷举映射 `CONTROL_PANEL_ACTION_OPERATION_NAMES` 与 `getControlPanelActionOperationName`。
  - 在 `src/ui/controlPanel.ts` 的 `openControlPanel` 分发边界为 `switch (actionId)` 增加独立 `try/catch`，按子操作精确归因调用 `service.reportError` 并在交互式子流程出错后安全回流主菜单。
- **单色光标原子批写、重置取消回流、状态感知预设占位与命令操作名统一**
  - 重构 `selectCursorStyleFlow` 切换 `solid` 流程：先收集颜色输入再通过单次 `updateSettingsBatch` 原子写入，避免中途取消留下半改状态或触发二次重载派发；为 `resetConfigFlow` 补齐 `FlowOptions` / `FlowOutcome` 支持，取消重置时可返回主菜单；新增状态感知 `buildPresetPlaceholder(config)`。
  - 在 `src/ui/copy.ts` 集中定义与 `package.json` 命令标题逐字一致的 `COMMAND_OPERATION_NAMES`，并在 `src/commands/registerCommands.ts` 与 `src/services/styleService.ts` 中统一引用。
- **外部自定义 CSS 快捷工作流与更多外观排版参数入口**
  - 新增 `src/styles/customCssTemplate.ts` 生成含公共 `--teriri-*` 变量注释与示例规则的标准中文模板；在 `package.json`、`src/constants.ts` 与 `src/commands/registerCommands.ts` 中注册第 13 条命令 `teririStyle.manageCustomCss`（标题“管理外部自定义 CSS”）。
  - 在 `src/ui/controlPanel.ts` 与 `src/ui/controlPanelModel.ts` 中新增 `manageCustomCssFlow` 并在控制面板与诊断面板补充外部自定义 CSS 直开与管理入口，全面接入 `service.isWebHost()` 守卫。
  - 在 `moreAppearanceFlow` 中补充 `visual.listRowBorderRadius`（0–16px）及三项 `typography.*` 排版配置快捷入口，并在 `src/ui/inputValidation.ts` 新增 `validateFontFamilyInput` 与 `validateCssSelectorInput` 纯函数校验器。

### 高频编辑调试浮层覆盖、主侧边栏毛玻璃与多主题分屏可读性改造（PR #25）

- **高频编辑与调试浮层补齐及查找替换纯合成层入场**
  - 在 `src/styles/modules/commandPalette.ts` 中为参数提示（`.parameter-hints-widget`）、符号重命名外框（`.rename-box`）、终端与列表简易查找栏（`.simple-find-part`）及调试浮动工具栏（`.debug-toolbar` 非祖先 `::before` 伪元素）补齐毛玻璃与圆角阴影视觉，并为 `div.monaco-editor .find-widget` 等浮层统一补齐 `teririFadeBigIn` / `teririFadeIn` 纯合成层入场动效与 `reducedMotion.ts` 降级注册。
- **主侧边栏视觉层级与多主题分屏可读性增强**
  - 在 `src/styles/modules/sidebar.ts`、`src/styles/modules/glassmorphism.ts`、`src/styles/modules/panel.ts`、`src/styles/modules/dialogs.ts`、`src/styles/modules/titleBar.ts` 与 `src/styles/modules/variables.ts` 中完善主侧边栏标题栏柔和毛玻璃与对称边框、纵横向分屏分割线边框、温和半透明输入框底色及深浅色语义令牌。
  - 在 `src/styles/modules/tabs.ts` 中补充多编辑器分屏非聚焦标签页语义色回退与高对比度内阴影关闭；在 `src/styles/modules/cursor.ts` 中将光标外发光限定至深色非高对比度工作台（浅色与高对比度主题统一关闭外发光）。

### 样式内核新版兼容、纯合成层与零模糊性能收敛及安全清洗加固（PR #24）

- **浮层、列表与动效新版 DOM 兼容及纯合成层收敛**
  - 在 `src/styles/modules/commandPalette.ts`、`src/styles/modules/scrollbar.ts`、`src/styles/modules/tabs.ts`、`src/styles/modules/chrome.ts`、`src/styles/modules/titleBar.ts`、`src/styles/modules/windowTransition.ts` 与 `src/styles/modules/reducedMotion.ts` 中对齐新版 VS Code 浮层与虚拟列表选择器排除策略，进一步收敛至纯合成层属性与零模糊无额外滤镜开销路径。
- **主题语义变量重构与 CSS 安全清洗器加固**
  - 重构 `src/styles/modules/variables.ts` 多主题与高对比度变量派生结构，并加固 `src/styles/sanitizer.ts` 对自定义颜色、字体族与 CSS 选择器的词法级安全清洗逻辑。

### 多光标定位、全平台界面字体、高对比度光标与浮层包含块兼容性修复（PR #22）

- **修复多光标定位与高对比度主题光标兼容**
  - 在 `src/styles/modules/cursor.ts` 中移除 `div.cursor` 上的 `position: relative` 以保留 Monaco 原生绝对定位，消除多光标（Multi-Cursor）重叠错位；在 `src/styles/modules/variables.ts` 中引入 `--teriri-cursor-color` 主题变量并将自定义光标及光晕规则限定至非高对比度工作台（`:not(.hc-black):not(.hc-light)`），确保高对比度主题完整保留原生光标。
- **修复全平台界面字体作用域与多级浮层包含块兼容**
  - 在 `src/styles/modules/typography.ts` 中将全局界面字体规则统一扩展至全平台 `.monaco-workbench`，覆盖 Windows / macOS / Linux 桌面端。
  - 在 `src/styles/modules/overlays.ts` 中将 `.monaco-inputbox-message` 输入框校验气泡排除出外层 `.context-view` 毛玻璃以消除双层叠加，将 `.monaco-submenu` 子菜单毛玻璃统一下沉至 `.monaco-submenu.monaco-menu-container::before` 非祖先伪元素避免建立包含块干扰多级子菜单定位，并补全 `.context-view` 四向翻转锚点（`.top.left` / `.top.right` / `.bottom.left` / `.bottom.right`）入场动效；同步更新 `src/styles/modules/tabs.ts`、`src/styles/modules/titleBar.ts`、`src/styles/modules/reducedMotion.ts` 及 CSS 回归与质量测试。

### 失焦补同步、软链真实路径归一化、严格路径解析与升级覆写自检加固（PR #21）

- **窗口失焦暂缓登记与重聚焦自动防抖补同步**
  - 在 `src/config/autoSync.ts` 中新增 `evaluateAutoApplyDecision` 与 `evaluateCustomCssSyncDecision` 决策模型，并在 `src/extension.ts` 与 `src/services/styleService.ts` 中接入 `onDidChangeWindowState`：窗口失焦期间发生的配置或外部自定义 CSS 变更会暂缓登记，待窗口重新聚焦后自动触发防抖补同步，兼顾多窗口写锁隔离与变更不遗漏。
- **符号链接真实路径归一化、严格路径解析与激活期升级覆写自检**
  - 在 `src/injector/fileInjector.ts` 中引入 `normalizePathKey` 真实路径归一化与 `hasOwnerInjectedPath` 只读归属校验，将主备份统一落在真实目标文件同目录并兼容清理旧版软链目录遗留备份；同步加固 `src/injector/pathResolver.ts` 严格路径解析逻辑。
  - 在 `src/services/styleService.ts` 与 `src/ui/copy.ts` 中新增扩展激活期轻量升级覆写自检：当检测到已记录归属路径在编辑器自动升级后被覆写为纯净文件时，非阻塞弹出带一键“重新应用样式”按钮的提示，并新增 `test/focusSyncAndUpgradeCheck.test.ts` 回归测试套件（测试文件总数增至 16 个）。

### 工程静态检查重构、CSS 质量门禁与 CI 去重（PR #19）

- **基于 TypeScript Compiler API（AST）重构静态检查**
  - 重构 `scripts/lint.mjs`，采用 TypeScript AST 替代正则表达式检测 `debugger`、`any` 类型及运行时 `console.log`（兼容括号与下标访问形式），同步校验禁止残留旧版外置资产目录与文件，并新增 `test/lint.test.ts` 回归测试套件。
- **补全 CSS 质量门禁、VSIX 校验与 CI 流水线去重**
  - 扩展 `test/cssQuality.test.ts` 覆盖语法完整性、合成层安全、主题语义与无障碍约束；同步完善 `scripts/verify-vsix.mjs` 与 `esbuild.config.mjs`。
  - 精简 `.github/workflows/ci.yml` 与 `.github/workflows/auto-merge.yml`：由于 `npm run package` 通过 `vscode:prepublish` 自动执行 `npm run build:prod`，移除重复构建步骤，统一流水线为 `npm ci`、`npm run lint`、`npm run typecheck`、`npm test`、`npm run package` 与 `npm run verify:vsix`。

### 新增独立标题栏模块、浮层补齐与空心框光标/面板修复（PR #18）

- **新增第 15 个独立样式模块 `teririStyle.modules.titleBar`（顶部自定义标题栏）**
  - 在 `package.json`（扩展配置项总数更新至 43 项）、`src/types.ts`、`src/config/defaults.ts`、`src/config/parser.ts`、`src/config/profile.ts`、`src/config/presets.ts`（5 套预设与 `MODULE_METADATA`）、`src/ui/copy.ts` 与 `src/styles/generator.ts` 中贯通 `teririStyle.modules.titleBar`（默认开启，应用级作用域，兼容旧版 14 模块配置档案平滑回退）。
  - 在 `src/styles/modules/variables.ts` 中新增 `--teriri-titlebar-bg`（支持深浅色主题动态派生及 `.hc-black`/`.hc-light` 高对比度不透明回退），并新增 `src/styles/modules/titleBar.ts` 覆盖 `.part.titlebar`、`.menubar-menu-button`、`.layout-controls-container` 与 `.command-center`，完整保留窗口拖拽语义（`-webkit-app-region`）与窗口控制按钮热区，同时在 `src/styles/modules/reducedMotion.ts` 中按模块开关动态注册标题栏动效选择器。
- **补齐代码操作浮层（`.action-widget`）与内联对话浮层（`.inline-chat-widget`）样式**
  - 在 `src/styles/modules/overlays.ts` 中为 `.action-widget` 补充单层毛玻璃、圆角、边框、阴影与入场动效，并同步在外层 `.context-view` 排除 `.action-widget` 以消除双层毛玻璃叠加；保持 `src/styles/modules/scrollbar.ts` 中 `.action-widget .monaco-list-row` 排除规则。
  - 在 `src/styles/modules/commandPalette.ts` 中为 `.monaco-editor .inline-chat-widget` 与 `.monaco-editor .zone-widget .inline-chat:not(:has(.inline-chat-widget))` 补充一致的单层毛玻璃与入场动效，并同步接入 `prefers-reduced-motion` 无障碍降级。
- **修复 `block-outline` 空心框光标内容遮挡**
  - 在 `src/styles/modules/cursor.ts` 中将 `solid` 与 `rainbow` 模式的不透明背景填充限定至 `:not(.cursor-block-outline-style) > div.cursor`，对 `.cursor-block-outline-style > div.cursor` 显式保持 `background: transparent !important` 并仅着色边框；在 `cursor.glow` 的 `::after` 伪元素中显式声明 `background: transparent !important`，确保空心框光标内字符始终清晰可读。
- **补齐快捷控制面板光标宽度与光晕配置入口**
  - 在 `src/ui/controlPanelModel.ts` 与 `src/ui/controlPanel.ts` 中扩展光标子菜单，新增光标宽度（1–8px，含推荐档位与合法性校验）及光标光晕一键开关入口，并同步丰富主菜单光标摘要展示。

### 新版 DOM 选择器对齐、性能优化与浮层缺陷修复（PR #16–#17）

- **对齐新版 VS Code DOM 选择器与主题语义防护，修复四类浮层缺陷（PR #17）**
  - 将主右键菜单毛玻璃下沉至非祖先 `.monaco-menu-container::before` 伪元素并移除 `forwards`，避免建立持久包含块干扰二级子菜单定位；将通知中心透明化精准收敛至结构壳层容器，保护内部进度条与滚动条。
  - 悬停提示框（`.monaco-hover:not(.hidden)`）仅应用外观与断行保护，不再覆写尺寸与滚动条以兼容拖拽缩放；对非高对比度与非重命名输入框施加透明底色隔离，同步补齐常驻栏、面板、副侧边栏、对话框与列表滚动条的兼容修复。
- **运行时渲染性能优化、选择器清洗加固与模块按需隔离（PR #16）**
  - 关键字高亮改用静态 `text-shadow` 并以 `:is(...)` 封装主题作用域，防止多选择器向浅色与高对比度主题泄漏；彩虹光标动画隔离至独立 `::before` GPU 合成层以避免与原生闪烁动画冲突；窗口平滑平移过渡排除终端容器（`:not(:has(> .terminal-outer-container))`）。
  - 加固 `src/styles/sanitizer.ts` 选择器清洗逻辑，并在 `src/styles/modules/reducedMotion.ts` 与 `keyframes.ts` 中按已启用模块动态注册动画与降级规则，避免输出无关模块 CSS。

### 配置档案对称校验、外部 CSS 监听加固与交互细节修复（PR #14–#15）

- **诊断面板、档案零变更提示与监听退避幂等修复（PR #15）**
  - 新增 `buildDiagnosticsPlaceholder` 明确区分 Web 宿主、已探测到路径与未探测到路径三种场景；新增 `buildImportNoChangeNotice` 按是否存在非法配置区分 `warning` / `info` 级别并规范句末格式；修复 `CustomCssWatcher.update()` 在 `retrying` 退避期重复调用时的幂等保护。
- **配置档案前置类型校验、对称路径选择与差异确认（PR #14）**
  - 在 `src/config/profile.ts` 中为所有已知配置键补充前置类型与枚举校验（布尔值、有限数值、合法枚举、非空 `cursor.color` 与字符串），非法值保留 `baseConfig` 原值并记入 `invalidKeys`。
  - `ParsedProfileResult` 仅将与 `baseConfig` 存在真实差异的合法键纳入 `settingsToApply` 与 `changedKeys`，新增 `inspectProfileJson` 预检外部 CSS 路径；`importProfileFlow` 支持与导出对称的外部 CSS 路径选择、模态差异确认弹窗与增量写入，并始终保护本机 `workbenchHtmlPath`。
- **外部 CSS 多窗口聚焦守卫、统一路径校验、符号链接解析与诊断可观测性（PR #14）**
  - 在 `src/config/autoSync.ts` 抽取纯函数守卫 `shouldTriggerCustomCssSync`，确保多窗口同时打开时仅聚焦窗口触发防抖同步与重载提示；新增共享路径解析与校验模块 `src/styles/customCssPath.ts`，拒绝相对路径与目录路径并解析符号链接真实目标。
  - `CustomCssWatcher` 监听真实父目录与文件名以兼容原子保存，维护 `idle` / `watching` / `retrying` / `error` 健康状态与指数退避延迟恢复；在 `StyleService.inspectCustomCssStatus` 与诊断面板（`buildDiagnosticsMenuItems`）展示解析路径、真实目标、可读性与监听健康态。

### UI 宿主声明、Web 守卫、状态模型 v2 与集中式交互体系（PR #12–#13）

- **声明 UI 宿主、浏览器 Web 守卫、状态模型 v2 与异步原子注入加固（PR #13）**
  - 在 `package.json` 声明 `extensionKind: ["ui"]`，确保在 Remote SSH / WSL / Dev Containers 中始终于本地桌面 UI 宿主运行；在浏览器 Web 宿主（如 vscode.dev / Codespaces Web）中识别 `unsupportedHost` 状态并安全降级，拦截本地注入的同时保留设置查看与 CSS 预览能力。
  - 将持久化卸载状态升级为 v2 多编辑器模型（按编辑器扩展根目录 `ownerId` 归属隔离，兼容旧版遗留记录），提取 `src/injector/errors.ts` 错误分类模块并加固异步原子注入引擎；新增 `test/styleServiceHostGuard.test.ts`。
- **集中式品牌文案、模块计数契约、QuickPick 返回导航与状态栏错误态高亮（PR #12）**
  - 引入 `src/ui/copy.ts`、`src/ui/controlPanelModel.ts`、`src/ui/quickPickController.ts` 与 `src/ui/quickPickHelper.ts`，统一品牌前缀（`Teriri 样式`）、子菜单原生返回导航与纯函数视图模型测试（`test/copyAndControlPanel.test.ts`）。
  - 严格分离 UI 区域模块计数（`enabledModules`）与附加样式分段（`extraSections`：光标、排版、内联/外部自定义 CSS）。
  - 完善底部状态栏 6 态展示与背景高亮：`enabled`（`已启用`）、`notInjected`（`$(warning) Teriri 样式 · 未注入`，警告背景）、`error`（`$(error) Teriri 样式 · 路径异常`，错误背景）、`unsupportedHost`（`$(globe) Teriri 样式 · 不支持 Web 宿主`，警告背景）、`pendingReload`（`待重载`，警告背景）与 `disabled`（`已禁用`）。

### 纯模块化样式架构重构、三类新模块与配置档案（PR #8–#11）

- **新增底部面板、副侧边栏、模态对话框三类模块，外部 CSS 受控监听与 JSON 配置档案（PR #11）**
  - 新增 `src/styles/modules/panel.ts`（承接原 `glassmorphism.ts` 中的四向面板标题栏圆角）、`src/styles/modules/auxiliaryBar.ts` 与 `src/styles/modules/dialogs.ts` 三个独立样式模块。
  - 新增生命周期受控的外部自定义 CSS 监听器（`src/services/customCssWatcher.ts`）与标准 JSON 配置档案导入导出模块（`src/config/profile.ts`，`schemaVersion: 1`，新增命令 `teririStyle.exportProfile` 与 `teririStyle.importProfile`）。
- **统一浮层令牌与间距体系、外置遮罩与单层菜单重构（PR #10）**
  - 统一浮层两档毛玻璃令牌（`--teriri-backdrop-elevated` / `--teriri-backdrop-subtle`）与间距/圆角层级，将命令面板全视口压暗遮罩外置至 `.monaco-workbench:has(...)`，重构单层 `.context-view` / `.monaco-menu-container` 毛玻璃以消除双层叠加。
- **重构纯模块化单轨样式架构与合成层动效（PR #9）**
  - 将原单体 `src/styles/modules.ts` 拆分为 `src/styles/modules/` 下按 UI 域组织的纯 TypeScript 模块生成器，全面迁移至纯合成层（`transform` / `opacity`）动效，并移除所有旧版外置 CSS 资产与读取代码（彻底删除外置资产目录与旧加载模块，实现运行时零外置 CSS 读取）。
  - 强化 `src/styles/sanitizer.ts` 对颜色、字体族与 CSS 选择器的安全清洗。
- **还原与文件锁边界保护及非阻塞通知统一（PR #8）**
  - 补齐 `src/injector/fileInjector.ts` 在备份还原与独占文件锁回收中的边界保护，统一非阻塞通知派发与光标文案。

### 注入安全、状态对齐、平台发布与基础质量门禁（PR #7）

- **目录级权限指引、原子写入与多窗口同步保护**
  - 首次创建 `.teriri-backup` 或临时文件失败时将已存在的 `targetPath` 传入错误分类器，并补齐 macOS / Linux 父目录级权限修复命令（`buildPermissionGuidance`）。
  - 为 `applyCssToFile` / `restoreFile` 增加内容无变更短路（返回 `action: 'noop'`）、空内容写备份保护、同目录临时文件 + `fs.renameSync` 原子写入（含状态文件与异常临时文件清理）以及基于独占锁文件（含过期锁回收）的跨进程互斥。
  - `shouldTriggerAutoApply` 增加 `isWindowFocused` 参数，`StyleService` 在非聚焦后台窗口跳过自动写盘；`applyCurrentStyle` 针对 `noop` 自动同步静默返回、手动命令仅非阻塞提示无需重载。
- **应用级配置作用域与空数值校验**
  - 为 `package.json` 中全部 `teririStyle.*` 配置项（当前共 43 项）统一声明 `"scope": "application"`，消除 `.vscode/settings.json` 工作区配置遮蔽全局写入的问题。
  - 提取纯函数数值校验器 `validateNumberInput`（`src/ui/inputValidation.ts`），先拦截空字符串与纯空白输入，防止下限为 `0` 的配置被误清零。
- **Linux Windsurf 自动探测与 Open VSX 发布链路修复**
  - 在 `getStandardInstallRoots` 的 Linux 候选路径中补充 `/usr/share/windsurf`、`/opt/windsurf` 与 `~/.local/share/windsurf`，同步更新 `package.json` 的 `teririStyle.workbenchHtmlPath` 描述。
  - 在 `devDependencies` 中添加 `ovsx` 并同步更新 `package-lock.json`，确保 `npm ci` 后 `npm run publish:ovsx` 开箱可用。
- **生产构建压缩、零依赖回归测试与打包校验**
  - 改造 `esbuild.config.mjs` 区分开发构建（`sourcemap: true, minify: false`）与生产构建（`npm run build:prod` 及 `vscode:prepublish`：`minify: true, sourcemap: false`），消除发布包中失效 `sourceMappingURL`。
  - `npm run typecheck` 同时覆盖 `tsconfig.json` 与 `tsconfig.test.json`（恢复 `noUnusedLocals` / `noUnusedParameters`）；`npm test` 编译前通过跨平台脚本自动清理 `out-test/`。
  - 新增 `npm run lint`、`npm run verify:vsix` 与 `package.json` <-> `DEFAULT_CONFIG` 双向 Schema 一致性回归测试。

### 稳定性与可读性修复（PR #6）

- **升级后备份还原保护与起止标记顺序校验**
  - 修正 `isHtmlPatched` 使用 `indexOf` 严格校验结束标记位于开始标记之后，避免倒序或畸形标记误判。
  - 调整 `restoreFile` 在写回备份前先读取目标文件并校验注入状态：当目标文件已为纯净状态（如 VS Code 自动升级替换后的新版 `workbench.html`）时，禁止用旧版 `.teriri-backup` 覆写宿主文件，仅清理陈旧备份与持久化路径记录并返回 `noop`（覆盖手动禁用与卸载钩子 `cleanupAllInjectedFiles`）。
- **重载提示与错误弹窗非阻塞派发**
  - 新增可注入依赖的非阻塞重载策略派发器（`src/services/reloadStrategy.ts`）：`auto` 模式非阻塞提示并立即触发 `workbench.action.reloadWindow`；`none` 模式非阻塞提示并立即返回；`prompt` 模式非阻塞弹出带操作按钮的通知并通过状态位实现并发去重（在 `finally` 可靠复位并捕获异常避免未处理拒绝）。
  - 解除 `StyleService` 中 `applyCurrentStyle`、`disableAndRestore` 与 `executePendingAutoSync`（含 `noop` 通知与 `reportError`）对 `DebouncedTaskRunner` 运行锁的阻塞。
- **复合 CSS 变量在 `.monaco-workbench` 作用域实时求值**
  - 在保留 `:root` 兜底的同时，于 `.monaco-workbench` 作用域同步重声明复合变量，确保在 `auto` / `dark` / `light` 模式下切换主题类（`.vs`、`.vs-dark`、`.hc-black`、`.hc-light`）时同元素实时重算。
- **收敛默认视觉装饰并补全浅色与高对比度主题可读性防护**
  - 将默认配置、`package.json` 与 `balanced` 预设光标默认值收敛为 `style: 'solid'`、`width: 2`、`glow: false`（`vivid-classic` 预设继续保留彩虹流光与光晕），并收敛 `cursor.glow` 开启时的伪元素光晕强度。
  - 将 `typography.hoverFontFamily` 默认值置为空字符串 `""` 以继承 VS Code 原生字体，非法输入经清洗后安全回退为空字符串。
  - 移除 `div.view-lines.monaco-mouse-cursor-text` 编辑区外阴影；引入主题感知文字发光变量 `--teriri-text-shadow-active`（深色收敛为 `6px` 柔和发光、浅色设为 `none`）。
  - 在 `auto` / `dark` / `light` 三种模式下均同时输出 `.monaco-workbench.hc-black` 与 `.monaco-workbench.hc-light` 高对比度双向无障碍防护：采用不透明原生背景、归零模糊与投影、直接覆写复合变量为 `none`、保留 `--vscode-contrastBorder` 边框并在高对比度主题下隐藏光标光晕。

### CSS 预览诊断、CI 流水线与精简打包（PR #5）

- **CSS 实时预览诊断命令（`teririStyle.previewCss`）**
  - 新增命令 **`Teriri 样式: 预览当前生成的 CSS`**，并接入快捷控制面板（「维护与诊断」分组）与诊断面板。
  - 基于当前生效配置与主题状态实时生成带诊断元信息（全局开关、主题适配、已启用模块、附加样式分段与告警提示）的完整 CSS，并在新编辑器标签页中打开预览，无需修改 `workbench.html`。
- **GitHub Actions CI 与 `.vscodeignore` 精简打包**
  - 新增 `.github/workflows/ci.yml` 自动化验证流水线，并通过 `.vscodeignore` 排除源码、测试、开发脚本、sourcemap 与预览 GIF，仅产出精简压缩后的扩展主 bundle 与卸载脚本。

### 修复、性能优化与多主题重构（PR #4）

- **核心交互与布局修复**
  - 修复三套标签页动效（`flip` / `scale` / `slide`）在原生 `.tabs-container > .tab` 上的选择器绑定，补全 `.moveLeft` 动效并清理冗余关键帧。
  - 为悬停提示框（`.monaco-hover`）补充横向防溢出断行约束（`overflow-wrap: anywhere`），防止长内容撑破视口。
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
