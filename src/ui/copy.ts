import { MODULE_METADATA } from '../config/presets';
import { COMMAND_IDS } from '../constants';
import {
  CursorStyle,
  CustomCssWatcherStatus,
  ExtraStyleSection,
  ModuleToggleConfig,
  MotionEasing,
  TabAnimationStyle,
  ThemeMode,
} from '../types';

/** 扩展对外全称（用于清单显示、状态栏名称、Tooltip 标题与预览头） */
export const BRAND_FULL_NAME = 'Teriri Custom Style';

/** 交互标题、命令分类、通知与状态栏统一使用的唯一品牌简称 */
export const BRAND_SHORT_NAME = 'Teriri 样式';

/** 统一品牌前缀（中文全角冒号） */
export const BRAND_PREFIX = `${BRAND_SHORT_NAME}：`;

/** 统一状态词典 */
export const STATUS_LABELS = {
  enabled: '已启用',
  disabled: '已禁用',
  injected: '已注入',
  notInjected: '未注入',
  pendingReload: '待重载',
  pathError: '路径异常',
  unsupportedHost: '不支持 Web 宿主',
} as const;

/** 浏览器 Web 宿主不支持本地注入的统一中文说明 */
export const UNSUPPORTED_WEB_HOST_MESSAGE =
  '当前运行于浏览器 Web 宿主，仅支持本地桌面版编辑器注入样式。';

/** 统一交互按钮文案 */
export const BUTTON_LABELS = {
  openSettings: '打开扩展设置',
  confirmReset: '确认恢复默认',
  confirmImport: '确认导入',
  confirmOverwrite: '确认覆盖',
  reloadNow: '立即重载窗口',
  reloadLater: '稍后手动重载',
  reapplyStyle: '重新应用样式',
  ignore: '忽略',
} as const;

/** 全部扩展命令的标准中文操作名（与 package.json contributes.commands[].title 严格一致） */
export const COMMAND_OPERATION_NAMES: Readonly<
  Record<keyof typeof COMMAND_IDS, string>
> = {
  openControlPanel: '打开快捷控制面板',
  toggleEnabled: '一键切换启用/禁用',
  selectPreset: '切换预设方案',
  toggleModules: '快速开关样式模块',
  enable: '启用并应用样式',
  disable: '禁用并还原原始样式',
  reapply: '重新应用样式',
  resetConfig: '恢复默认配置',
  openSettings: '打开扩展设置',
  previewCss: '预览当前生成的 CSS',
  exportProfile: '导出配置档案 (JSON)',
  importProfile: '导入配置档案 (JSON)',
  manageCustomCss: '管理外部自定义 CSS',
};

/** 探测到的深浅色主题中文标签 */
export const DETECTED_COLOR_THEME_LABELS: Readonly<
  Record<'dark' | 'light', string>
> = {
  dark: '深色',
  light: '浅色',
};

/** 外部自定义 CSS 监听器健康状态中文标签 */
export const CUSTOM_CSS_WATCHER_STATUS_LABELS: Readonly<
  Record<CustomCssWatcherStatus, string>
> = {
  idle: '未监听',
  watching: '监听中',
  retrying: '重试恢复中',
  error: '监听异常',
};

/** 统一悬停组件称谓 */
export const HOVER_WIDGET_TERM = '悬停提示框';

/** 路径探测来源中文标签（不暴露内部配置键名） */
export const PATH_SOURCE_LABELS: Readonly<
  Record<'custom' | 'appRoot' | 'systemScan', string>
> = {
  custom: '用户手动指定路径',
  appRoot: '当前实例自动探测',
  systemScan: '系统标准安装目录扫描',
};

/** 附加样式分段中文名称映射 */
export const EXTRA_SECTION_LABELS: Readonly<Record<ExtraStyleSection, string>> = {
  cursor: '光标样式',
  typography: '字体与排版',
  customCssFile: '外部自定义 CSS 文件',
  customCssInline: '内联自定义 CSS 片段',
};

/** 15 个 UI 区域模块的中文名称查找表 */
export const MODULE_LABEL_MAP: Readonly<Record<keyof ModuleToggleConfig, string>> =
  MODULE_METADATA.reduce(
    (acc, item) => {
      acc[item.key] = item.label;
      return acc;
    },
    {} as Record<keyof ModuleToggleConfig, string>,
  );

/** 枚举选项元数据（与 package.json enumDescriptions 保持一致） */
export interface EnumOptionCopy<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly detail: string;
}

export const TAB_STYLE_OPTIONS: readonly EnumOptionCopy<TabAnimationStyle>[] = [
  {
    value: 'flip',
    label: '3D 翻转入场 (flip)',
    detail: '新建标签页以 3D 翻转视角切入（默认推荐）',
  },
  {
    value: 'scale',
    label: '缩放弹出入场 (scale)',
    detail: '新建标签页以弹性缩放方式柔和弹出',
  },
  {
    value: 'slide',
    label: '横向滑入入场 (slide)',
    detail: '新建标签页以轻量横向位移平稳滑入',
  },
] as const;

export const CURSOR_STYLE_OPTIONS: readonly EnumOptionCopy<CursorStyle>[] = [
  {
    value: 'rainbow',
    label: '彩虹流光渐变 (rainbow)',
    detail: '经典炫彩彩虹流光渐变光标效果',
  },
  {
    value: 'solid',
    label: '自定义单色光标 (solid)',
    detail: '使用自定义单色渲染光标，可在下方直接设置颜色值（默认）',
  },
  {
    value: 'default',
    label: '编辑器原生光标 (default)',
    detail: '保留 VS Code 编辑器原生光标外观，不覆盖光标样式',
  },
] as const;

export const THEME_MODE_OPTIONS: readonly EnumOptionCopy<ThemeMode>[] = [
  {
    value: 'auto',
    label: '自动适配深浅色 (auto)',
    detail: '自动跟随当前 VS Code 深色、浅色与高对比度主题实时切换（推荐）',
  },
  {
    value: 'dark',
    label: '强制深色玻璃 (dark)',
    detail: '始终使用深色毛玻璃色调与阴影（高对比度主题仍自动降级保护）',
  },
  {
    value: 'light',
    label: '强制浅色玻璃 (light)',
    detail: '始终使用浅色毛玻璃色调与阴影（高对比度主题仍自动降级保护）',
  },
] as const;

export const MOTION_EASING_OPTIONS: readonly EnumOptionCopy<MotionEasing>[] = [
  {
    value: 'smooth',
    label: '流畅缓动 (smooth)',
    detail: '柔和减速收尾（cubic-bezier(0.22, 1, 0.36, 1)，默认推荐）',
  },
  {
    value: 'bouncy',
    label: '弹性非线性 (bouncy)',
    detail: '带轻微回弹张力的非线性曲线（cubic-bezier(0.41, 0.61, 0, 1.15)）',
  },
  {
    value: 'snappy',
    label: '利落快进 (snappy)',
    detail: '起止干脆的响应型曲线（cubic-bezier(0.4, 0, 0.2, 1)）',
  },
  {
    value: 'linear',
    label: '线性匀速 (linear)',
    detail: '全程匀速过渡，无加减速变化（linear）',
  },
] as const;

/** 根据枚举值获取展示标签 */
export function getEnumOptionLabel<T extends string>(
  options: readonly EnumOptionCopy<T>[],
  value: T,
): string {
  const found = options.find((item) => item.value === value);
  return found ? found.label : value;
}

/** 统一格式化 QuickPick / InputBox 标题 */
export function formatTitle(subtitle: string): string {
  return `${BRAND_PREFIX}${subtitle}`;
}

/** 统一格式化状态栏紧凑文本（例如 "$(sparkle) Teriri 样式 · 已启用"） */
export function formatStatusBarText(icon: string, statusText: string): string {
  return `${icon} ${BRAND_SHORT_NAME} · ${statusText}`;
}

/** 统一包装面向用户的信息/告警通知，确保携带唯一品牌前缀且不重复拼接 */
export function formatNotification(message: string): string {
  if (message.startsWith(BRAND_PREFIX)) {
    return message;
  }
  return `${BRAND_PREFIX}${message}`;
}

/** 统一包装错误通知 */
export function formatErrorNotification(
  operationName: string,
  detail: string,
): string {
  return `${BRAND_PREFIX}${operationName}失败：${detail}`;
}

/** 统一布尔开关状态词（已启用 / 已禁用） */
export function formatToggleStatus(enabled: boolean): string {
  return enabled ? STATUS_LABELS.enabled : STATUS_LABELS.disabled;
}

/** 统一模块计数分数排版（无空格，如 "14/15"） */
export function formatModuleCount(
  enabled: number,
  total: number = MODULE_METADATA.length,
): string {
  return `${enabled}/${total}`;
}

/** 统一数值与单位排版（无空格，如 "12px"、"0.5x"、"120%"） */
export function formatNumberUnit(value: number, unit: string): string {
  return unit ? `${value}${unit}` : `${value}`;
}

/** 统一格式化样式应用/更新完成摘要通知（严格采用 15 个 UI 区域模块口径） */
export function formatApplySummary(params: {
  action: 'injected' | 'updated';
  enabledModuleCount: number;
  totalModuleCount?: number;
  reasonLabel?: string;
}): string {
  const total = params.totalModuleCount ?? MODULE_METADATA.length;
  const countText = formatModuleCount(params.enabledModuleCount, total);
  const prefix = params.reasonLabel ? `${params.reasonLabel}，` : '';
  const body =
    params.action === 'injected'
      ? `${prefix}已成功启用并注入样式（已启用 ${countText} 个模块）。`
      : `${prefix}已成功更新样式注入（已启用 ${countText} 个模块）。`;
  return formatNotification(body);
}
