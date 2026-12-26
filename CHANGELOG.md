# 更新日志（Changelog）

本文件记录 **Teriri Custom Style** 独立 VS Code 扩展的重要变更。版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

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
