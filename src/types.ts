/** 窗口重载策略 */
export type ReloadStrategy = 'prompt' | 'auto' | 'none';

/** 动效缓动曲线预设 */
export type MotionEasing = 'smooth' | 'bouncy' | 'snappy' | 'linear';

/** 标签页入场动画风格 */
export type TabAnimationStyle = 'flip' | 'scale' | 'slide';

/** 深浅色主题适配模式 */
export type ThemeMode = 'auto' | 'dark' | 'light';

/** 光标视觉风格 */
export type CursorStyle = 'rainbow' | 'solid' | 'default';

/** 按 UI 区域划分的模块开关集合 */
export interface ModuleToggleConfig {
  glassmorphism: boolean;
  sidebar: boolean;
  editor: boolean;
  tabs: boolean;
  commandPalette: boolean;
  statusBar: boolean;
  activityBar: boolean;
  notifications: boolean;
  menus: boolean;
  scrollbar: boolean;
  panel: boolean;
  auxiliaryBar: boolean;
  dialogs: boolean;
  titleBar: boolean;
  windowTransition: boolean;
}

/** 视觉参数配置 */
export interface VisualConfig {
  /** 毛玻璃模糊半径 (px) */
  blur: number;
  /** 浮层背景不透明度 (0-1) */
  opacity: number;
  /** 背景亮度 (%) */
  brightness: number;
  /** 背景饱和度 (%) */
  saturate: number;
  /** 浮层圆角半径 (px) */
  borderRadius: number;
  /** 列表行圆角半径 (px) */
  listRowBorderRadius: number;
}

/** 动效参数配置 */
export interface MotionConfig {
  /** 动效总开关 */
  enabled: boolean;
  /** 动画时长倍率 */
  durationScale: number;
  /** 基础参考时长 (ms) */
  baseDuration: number;
  /** 缓动曲线预设 */
  easing: MotionEasing;
  /** 标签页打开动效风格 */
  tabStyle: TabAnimationStyle;
  /** 是否遵循 prefers-reduced-motion */
  respectReducedMotion: boolean;
}

/** 主题适配配置 */
export interface ThemeConfig {
  mode: ThemeMode;
}

/** 光标样式配置 */
export interface CursorConfig {
  style: CursorStyle;
  width: number;
  glow: boolean;
  color: string;
}

/** 字体与排版配置 */
export interface TypographyConfig {
  uiFontFamily: string;
  hoverFontFamily: string;
  keywordHighlightSelector: string;
}

/** 界面交互配置 */
export interface UiConfig {
  /** 是否在底部状态栏显示快捷控制按钮 */
  showStatusBar: boolean;
}

/** 侧边栏个性化配置 */
export interface SidebarConfig {
  /** 是否在资源管理器选中/悬停文件项右侧显示经典 Emoji 指示图标 */
  showEmojiIndicator: boolean;
}

/** 完整的扩展配置模型 */
export interface TeririStyleConfig {
  enabled: boolean;
  reloadStrategy: ReloadStrategy;
  workbenchHtmlPath: string;
  autoApplyOnConfigChange: boolean;
  ui: UiConfig;
  modules: ModuleToggleConfig;
  visual: VisualConfig;
  motion: MotionConfig;
  theme: ThemeConfig;
  cursor: CursorConfig;
  typography: TypographyConfig;
  sidebar: SidebarConfig;
  customCss: string;
  customCssPath: string;
}

/** 注入状态诊断快照 */
export interface InjectionStatusSnapshot {
  /** 是否成功解析到 workbench.html */
  resolved: boolean;
  /** 目标路径（若解析成功） */
  targetPath?: string;
  /** 路径来源 */
  source?: 'custom' | 'appRoot' | 'systemScan';
  /** 目标文件是否已包含注入标记 */
  isPatched: boolean;
  /** 是否存在纯净备份文件 */
  hasBackup: boolean;
  /** 当前是否运行在不支持本地注入的宿主（如浏览器 Web 宿主） */
  unsupportedHost?: boolean;
  /** 若解析或读取失败时的错误摘要 */
  errorMessage?: string;
}

/** 外部自定义 CSS 文件监听器健康状态 */
export type CustomCssWatcherStatus = 'idle' | 'watching' | 'retrying' | 'error';

/** 外部自定义 CSS 路径解析与监听健康状态诊断快照 */
export interface CustomCssStatusSnapshot {
  /** 是否配置了外部自定义 CSS 路径 */
  configured: boolean;
  /** 用户配置的原始路径文本 */
  configuredPath?: string;
  /** 展开主目录并规范化后的绝对路径 */
  resolvedPath?: string;
  /** 解析符号链接后的真实目标文件路径 */
  realTargetPath?: string;
  /** 配置的路径格式与目标类型是否合法（拒绝相对路径与目录路径） */
  pathValid: boolean;
  /** 目标文件当前是否存在且可读 */
  readable: boolean;
  /** 外部 CSS 监听器健康状态 */
  watcherStatus: CustomCssWatcherStatus;
  /** 当前延迟恢复重试次数 */
  retryCount: number;
  /** 最近一次路径校验或监听异常的中文说明 */
  lastError?: string;
}

/** 抽象的配置读取接口，便于在 VS Code 与纯单元测试环境中复用 */
export interface ConfigReader {
  get<T>(section: string): T | undefined;
}

/** CSS 生成选项 */
export interface GenerateCssOptions {
  /** @deprecated 保留的可选兼容字段；内置样式已全面内聚为 TypeScript 模块，运行时不再读取外置 CSS 文件 */
  assetsRoot?: string;
  /** 当前 VS Code 主题深浅色提示（当 theme.mode 为 auto 时辅助参考） */
  detectedColorTheme?: 'dark' | 'light';
}

/** 附加样式分段类型（不计入 15 个可开关 UI 区域模块） */
export type ExtraStyleSection =
  | 'cursor'
  | 'typography'
  | 'customCssFile'
  | 'customCssInline';

/** CSS 生成结果 */
export interface GeneratedCssResult {
  /** 最终生成的完整 CSS 文本 */
  css: string;
  /** 已启用的 UI 区域模块名称列表（严格仅包含 15 个可开关 UI 区域模块） */
  enabledModules: Array<keyof ModuleToggleConfig>;
  /** 已启用的附加样式分段列表（光标、排版、外部/内联自定义 CSS） */
  extraSections: ExtraStyleSection[];
  /** 生成过程中产生的非致命告警（如自定义 CSS 文件不存在） */
  warnings: string[];
}

/** 样式注入操作结果 */
export interface InjectionResult {
  /** 操作类型：首次注入 / 幂等更新 / 已还原 / 未发现注入内容 */
  action: 'injected' | 'updated' | 'restored' | 'noop';
  /** 目标 workbench.html 路径 */
  targetPath: string;
  /** 备份文件路径 */
  backupPath: string;
  /** 本次是否新创建或刷新了备份 */
  backupCreated: boolean;
}

/** 单个编辑器实例的持久化注入归属记录 */
export interface PersistedOwnerRecord {
  /** 归属该编辑器实例的已注入 workbench.html 路径列表 */
  injectedPaths: string[];
  /** 可选记录该编辑器的 appRoot 路径（便于诊断） */
  appRoot?: string;
  /** 该归属记录最近一次更新的 ISO 时间戳 */
  updatedAt: string;
}

/** 持久化状态文件内容（v2 归属化模型，兼容读取旧版 v1） */
export interface PersistedInjectionState {
  /** 状态文件结构版本号 */
  version: 2;
  /** 按规范化编辑器扩展根目录 ownerId 索引的各编辑器注入记录 */
  owners: Record<string, PersistedOwnerRecord>;
  /** 从旧版 v1 迁移且尚未被具体编辑器认领的遗留注入路径 */
  legacyPaths: string[];
  /** 所有活跃归属路径与遗留路径的去重汇总视图（向后兼容只读访问） */
  injectedPaths: string[];
  /** 最近一次更新的 ISO 时间戳 */
  updatedAt: string;
}
