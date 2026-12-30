import {
  ModuleToggleConfig,
  TeririStyleConfig,
} from '../types';
import { DEFAULT_CONFIG } from './defaults';
import { createMapConfigReader, parseConfig } from './parser';

/** 样式模块元数据定义 */
export interface ModuleMetadataItem {
  readonly key: keyof ModuleToggleConfig;
  readonly configKey: `modules.${keyof ModuleToggleConfig}`;
  readonly label: string;
  readonly description: string;
}

/** 15 个可独立控制的样式模块元数据 */
export const MODULE_METADATA: readonly ModuleMetadataItem[] = [
  {
    key: 'glassmorphism',
    configKey: 'modules.glassmorphism',
    label: '毛玻璃与背景透明',
    description: '工作台底色统一、标签栏透明与温和半透明输入框底色、纵横向分屏分割线边框与基础列表行圆角',
  },
  {
    key: 'sidebar',
    configKey: 'modules.sidebar',
    label: '侧边栏与资源管理器',
    description: '文件列表纯合成层入场与选中过渡、可选 Emoji 状态指示图标与扩展列表位偏移保护',
  },
  {
    key: 'editor',
    configKey: 'modules.editor',
    label: '编辑器区域',
    description: '当前行号放大高亮、顶部粘性代码导航毛玻璃、面包屑入场动画与关键字高亮光效',
  },
  {
    key: 'tabs',
    configKey: 'modules.tabs',
    label: '标签页动效',
    description: '新建入场（支持 flip / scale / slide 三种风格）、激活脉冲与悬停色效',
  },
  {
    key: 'commandPalette',
    configKey: 'modules.commandPalette',
    label: '命令面板与浮层弹窗',
    description: 'Quick Input 命令框、顶部命令中心、查找替换与终端简易查找、代码补全、参数提示、符号重命名外框、调试浮动工具栏、悬停提示框与内联对话浮层',
  },
  {
    key: 'statusBar',
    configKey: 'modules.statusBar',
    label: '底部状态栏',
    description: '底部状态栏圆角、微透明玻璃质感与状态项交互过渡',
  },
  {
    key: 'activityBar',
    configKey: 'modules.activityBar',
    label: '活动栏',
    description: '活动栏（左/右/顶/底布局）图标过渡、微透明背景、分隔边框与选中高亮动效',
  },
  {
    key: 'notifications',
    configKey: 'modules.notifications',
    label: '通知中心与弹窗',
    description: '通知中心与弹出通知的毛玻璃背景、圆角外观及入场动效',
  },
  {
    key: 'menus',
    configKey: 'modules.menus',
    label: '右键菜单与上下文浮层',
    description: '右键菜单、上下文下拉浮层与代码操作菜单（Quick Fix / 重构）的毛玻璃、圆角及入场动效',
  },
  {
    key: 'scrollbar',
    configKey: 'modules.scrollbar',
    label: '滚动条与列表动效',
    description: '圆角滚动条外观，以及列表侧滑入场与悬停/聚焦水平位移过渡动效',
  },
  {
    key: 'panel',
    configKey: 'modules.panel',
    label: '底部面板（终端/输出/问题）',
    description: '面板四向标题栏圆角、对称分隔边框、微透明表面与标签切换纯合成层动效',
  },
  {
    key: 'auxiliaryBar',
    configKey: 'modules.auxiliaryBar',
    label: '副侧边栏（Chat/大纲/辅助视图）',
    description: '副侧边栏微透明背景、左右停靠对称边框、列表行圆角与标签/视图切换纯合成层动效',
  },
  {
    key: 'dialogs',
    configKey: 'modules.dialogs',
    label: '模态对话框与内联 Peek 视图',
    description: '模态确认弹窗与内联 Peek 预览浮层的毛玻璃质感、圆角阴影与纯合成层入场动画',
  },
  {
    key: 'titleBar',
    configKey: 'modules.titleBar',
    label: '顶部自定义标题栏',
    description: '自定义标题栏微透明表面、分隔边框，以及菜单按钮、布局控件与命令中心的圆角玻璃质感（完整保留窗口拖拽区与控制按钮热区）',
  },
  {
    key: 'windowTransition',
    configKey: 'modules.windowTransition',
    label: '窗口平滑平移过渡',
    description: '窗口分割区域、侧边栏切换与布局调整时的平滑平移过渡动画（排除终端容器，需开启总动效开关；默认关闭，开启可能增加缩放重排开销）',
  },
] as const;

/** 内置样式预设定义 */
export interface StylePreset {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly detail: string;
  /** 相对于 teririStyle 命名空间的扁平配置键值映射 */
  readonly values: Readonly<Record<string, unknown>>;
}

/**
 * 5 套内置实用中文预设方案：
 * - 均衡默认：平衡毛玻璃质感与动效流畅度
 * - 极致毛玻璃：更高模糊度、更低不透明度与更大圆角
 * - 轻量极速：关闭非核心重动效、缩短动画时长、适合低配设备
 * - 静态无动效：仅保留毛玻璃、圆角与排版美化，完全关闭动画
 * - 炫彩经典：保留原始项目的彩虹光标、弹性动效与完整视觉特性
 */
export const STYLE_PRESETS: readonly StylePreset[] = [
  {
    id: 'balanced',
    name: '均衡默认',
    summary: '平衡毛玻璃质感与动效流畅度（推荐）',
    detail: '模糊 12px · 不透明度 0.2 · 圆角 12px · 流畅缓动 1.0x · 启用 14/15 模块（关闭窗口平滑平移过渡）· 2px 单色光标',
    values: {
      'modules.glassmorphism': true,
      'modules.sidebar': true,
      'modules.editor': true,
      'modules.tabs': true,
      'modules.commandPalette': true,
      'modules.statusBar': true,
      'modules.activityBar': true,
      'modules.notifications': true,
      'modules.menus': true,
      'modules.scrollbar': true,
      'modules.panel': true,
      'modules.auxiliaryBar': true,
      'modules.dialogs': true,
      'modules.titleBar': true,
      'modules.windowTransition': false,
      'visual.blur': 12,
      'visual.opacity': 0.2,
      'visual.brightness': 120,
      'visual.saturate': 120,
      'visual.borderRadius': 12,
      'visual.listRowBorderRadius': 4,
      'motion.enabled': true,
      'motion.durationScale': 1,
      'motion.baseDuration': 300,
      'motion.easing': 'smooth',
      'motion.tabStyle': 'flip',
      'cursor.style': 'solid',
      'cursor.width': 2,
      'cursor.glow': false,
      'sidebar.showEmojiIndicator': false,
    },
  },
  {
    id: 'ultra-glass',
    name: '极致毛玻璃',
    summary: '更高模糊度、更低不透明度与更大圆角，通透感更强',
    detail: '模糊 24px · 不透明度 0.12 · 饱和度 150% · 圆角 18px · 流畅缓动 · 缩放标签页 · 3px 单色发光光标 · 启用 14/15 模块（关闭窗口平滑平移过渡）',
    values: {
      'modules.glassmorphism': true,
      'modules.sidebar': true,
      'modules.editor': true,
      'modules.tabs': true,
      'modules.commandPalette': true,
      'modules.statusBar': true,
      'modules.activityBar': true,
      'modules.notifications': true,
      'modules.menus': true,
      'modules.scrollbar': true,
      'modules.panel': true,
      'modules.auxiliaryBar': true,
      'modules.dialogs': true,
      'modules.titleBar': true,
      'modules.windowTransition': false,
      'visual.blur': 24,
      'visual.opacity': 0.12,
      'visual.brightness': 115,
      'visual.saturate': 150,
      'visual.borderRadius': 18,
      'visual.listRowBorderRadius': 8,
      'motion.enabled': true,
      'motion.durationScale': 1,
      'motion.baseDuration': 320,
      'motion.easing': 'smooth',
      'motion.tabStyle': 'scale',
      'cursor.style': 'solid',
      'cursor.width': 3,
      'cursor.glow': true,
      'sidebar.showEmojiIndicator': false,
    },
  },
  {
    id: 'lightweight',
    name: '轻量极速',
    summary: '关闭非核心重动效、缩短动画时长，适合低配设备与高频开发',
    detail: '模糊 6px · 不透明度 0.45 · 利落缓动 0.55x · 启用 9/15 模块（关闭侧边栏、标签页、滚动条、底部面板、副侧边栏与窗口平滑平移过渡）· 原生光标',
    values: {
      'modules.glassmorphism': true,
      'modules.sidebar': false,
      'modules.editor': true,
      'modules.tabs': false,
      'modules.commandPalette': true,
      'modules.statusBar': true,
      'modules.activityBar': true,
      'modules.notifications': true,
      'modules.menus': true,
      'modules.scrollbar': false,
      'modules.panel': false,
      'modules.auxiliaryBar': false,
      'modules.dialogs': true,
      'modules.titleBar': true,
      'modules.windowTransition': false,
      'visual.blur': 6,
      'visual.opacity': 0.45,
      'visual.brightness': 105,
      'visual.saturate': 110,
      'visual.borderRadius': 8,
      'visual.listRowBorderRadius': 4,
      'motion.enabled': true,
      'motion.durationScale': 0.55,
      'motion.baseDuration': 180,
      'motion.easing': 'snappy',
      'motion.tabStyle': 'slide',
      'cursor.style': 'default',
      'cursor.width': 2,
      'cursor.glow': false,
      'sidebar.showEmojiIndicator': false,
    },
  },
  {
    id: 'static',
    name: '静态无动效',
    summary: '仅保留毛玻璃、圆角与排版美化，完全关闭所有过渡与关键帧动画',
    detail: '动效已禁用 · 模糊 12px · 不透明度 0.25 · 圆角 12px · 启用 12/15 模块（关闭标签页、滚动条与窗口平滑平移过渡）· 原生光标',
    values: {
      'modules.glassmorphism': true,
      'modules.sidebar': true,
      'modules.editor': true,
      'modules.tabs': false,
      'modules.commandPalette': true,
      'modules.statusBar': true,
      'modules.activityBar': true,
      'modules.notifications': true,
      'modules.menus': true,
      'modules.scrollbar': false,
      'modules.panel': true,
      'modules.auxiliaryBar': true,
      'modules.dialogs': true,
      'modules.titleBar': true,
      'modules.windowTransition': false,
      'visual.blur': 12,
      'visual.opacity': 0.25,
      'visual.brightness': 115,
      'visual.saturate': 120,
      'visual.borderRadius': 12,
      'visual.listRowBorderRadius': 4,
      'motion.enabled': false,
      'motion.durationScale': 1,
      'motion.baseDuration': 300,
      'motion.easing': 'linear',
      'motion.tabStyle': 'slide',
      'cursor.style': 'default',
      'cursor.width': 2,
      'cursor.glow': false,
      'sidebar.showEmojiIndicator': false,
    },
  },
  {
    id: 'vivid-classic',
    name: '炫彩经典',
    summary: '还原原始项目的彩虹流光光标、弹性非线性动效与完整视觉特性',
    detail: '彩虹光标 4px + 光晕 · 弹性缓动 · 3D 翻转标签页 · 全开 15/15 模块与经典 Emoji 指示',
    values: {
      'modules.glassmorphism': true,
      'modules.sidebar': true,
      'modules.editor': true,
      'modules.tabs': true,
      'modules.commandPalette': true,
      'modules.statusBar': true,
      'modules.activityBar': true,
      'modules.notifications': true,
      'modules.menus': true,
      'modules.scrollbar': true,
      'modules.panel': true,
      'modules.auxiliaryBar': true,
      'modules.dialogs': true,
      'modules.titleBar': true,
      'modules.windowTransition': true,
      'visual.blur': 14,
      'visual.opacity': 0.18,
      'visual.brightness': 125,
      'visual.saturate': 140,
      'visual.borderRadius': 14,
      'visual.listRowBorderRadius': 6,
      'motion.enabled': true,
      'motion.durationScale': 1.05,
      'motion.baseDuration': 320,
      'motion.easing': 'bouncy',
      'motion.tabStyle': 'flip',
      'cursor.style': 'rainbow',
      'cursor.width': 4,
      'cursor.glow': true,
      'sidebar.showEmojiIndicator': true,
    },
  },
] as const;

/** 根据 ID 查找内置预设 */
export function getPresetById(id: string): StylePreset | undefined {
  return STYLE_PRESETS.find((preset) => preset.id === id);
}

/** 统计当前已启用的模块数量 */
export function countEnabledModules(modules: ModuleToggleConfig): number {
  let count = 0;
  for (const item of MODULE_METADATA) {
    if (modules[item.key]) {
      count += 1;
    }
  }
  return count;
}

/** 将嵌套配置对象扁平化为以点号分隔的键值映射 */
export function flattenConfig(
  config: TeririStyleConfig,
): Record<string, unknown> {
  return {
    enabled: config.enabled,
    reloadStrategy: config.reloadStrategy,
    workbenchHtmlPath: config.workbenchHtmlPath,
    autoApplyOnConfigChange: config.autoApplyOnConfigChange,
    'ui.showStatusBar': config.ui.showStatusBar,
    'modules.glassmorphism': config.modules.glassmorphism,
    'modules.sidebar': config.modules.sidebar,
    'modules.editor': config.modules.editor,
    'modules.tabs': config.modules.tabs,
    'modules.commandPalette': config.modules.commandPalette,
    'modules.statusBar': config.modules.statusBar,
    'modules.activityBar': config.modules.activityBar,
    'modules.notifications': config.modules.notifications,
    'modules.menus': config.modules.menus,
    'modules.scrollbar': config.modules.scrollbar,
    'modules.panel': config.modules.panel,
    'modules.auxiliaryBar': config.modules.auxiliaryBar,
    'modules.dialogs': config.modules.dialogs,
    'modules.titleBar': config.modules.titleBar,
    'modules.windowTransition': config.modules.windowTransition,
    'visual.blur': config.visual.blur,
    'visual.opacity': config.visual.opacity,
    'visual.brightness': config.visual.brightness,
    'visual.saturate': config.visual.saturate,
    'visual.borderRadius': config.visual.borderRadius,
    'visual.listRowBorderRadius': config.visual.listRowBorderRadius,
    'motion.enabled': config.motion.enabled,
    'motion.durationScale': config.motion.durationScale,
    'motion.baseDuration': config.motion.baseDuration,
    'motion.easing': config.motion.easing,
    'motion.tabStyle': config.motion.tabStyle,
    'motion.respectReducedMotion': config.motion.respectReducedMotion,
    'theme.mode': config.theme.mode,
    'cursor.style': config.cursor.style,
    'cursor.width': config.cursor.width,
    'cursor.glow': config.cursor.glow,
    'cursor.color': config.cursor.color,
    'typography.uiFontFamily': config.typography.uiFontFamily,
    'typography.hoverFontFamily': config.typography.hoverFontFamily,
    'typography.keywordHighlightSelector':
      config.typography.keywordHighlightSelector,
    'sidebar.showEmojiIndicator': config.sidebar.showEmojiIndicator,
    customCss: config.customCss,
    customCssPath: config.customCssPath,
  };
}

/**
 * 纯函数：将指定预设合并到基础配置上并通过 parseConfig 做范围与枚举校验。
 */
export function applyPresetToConfig(
  baseConfig: TeririStyleConfig,
  preset: StylePreset,
): TeririStyleConfig {
  const merged = {
    ...flattenConfig(baseConfig),
    ...preset.values,
  };
  return parseConfig(createMapConfigReader(merged));
}

/**
 * 检测当前配置是否精确匹配某套内置预设（仅比对该预设定义的字段）。
 */
export function detectMatchingPreset(
  config: TeririStyleConfig,
): StylePreset | undefined {
  const flat = flattenConfig(config);
  for (const preset of STYLE_PRESETS) {
    const entries = Object.entries(preset.values);
    const matched = entries.every(([key, expected]) => flat[key] === expected);
    if (matched) {
      return preset;
    }
  }
  return undefined;
}

/**
 * 返回执行“恢复默认配置”时需要重置的所有配置键（不含用户自定义的 workbenchHtmlPath，
 * 但包含所有样式、动效、主题、光标、排版与界面设置）。
 */
export function getResettableConfigKeys(): string[] {
  return Object.keys(flattenConfig(DEFAULT_CONFIG)).filter(
    (key) => key !== 'workbenchHtmlPath',
  );
}
