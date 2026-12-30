import {
  countEnabledModules,
  detectMatchingPreset,
  MODULE_METADATA,
  ModuleMetadataItem,
  STYLE_PRESETS,
  StylePreset,
} from '../config/presets';
import { ParsedProfileResult } from '../config/profile';
import {
  CursorStyle,
  CustomCssStatusSnapshot,
  InjectionStatusSnapshot,
  MotionEasing,
  TabAnimationStyle,
  TeririStyleConfig,
  ThemeMode,
} from '../types';
import {
  BUTTON_LABELS,
  COMMAND_OPERATION_NAMES,
  CURSOR_STYLE_OPTIONS,
  CUSTOM_CSS_WATCHER_STATUS_LABELS,
  EnumOptionCopy,
  EXTRA_SECTION_LABELS,
  formatModuleCount,
  formatNumberUnit,
  formatToggleStatus,
  getEnumOptionLabel,
  HOVER_WIDGET_TERM,
  MOTION_EASING_OPTIONS,
  PATH_SOURCE_LABELS,
  STATUS_LABELS,
  TAB_STYLE_OPTIONS,
  THEME_MODE_OPTIONS,
  UNSUPPORTED_WEB_HOST_MESSAGE,
} from './copy';
import { QUICK_PICK_SEPARATOR_KIND } from './quickPickController';

/** 纯函数菜单项模型（结构兼容 vscode.QuickPickItem） */
export interface MenuQuickPickItem {
  label: string;
  kind?: number;
  description?: string;
  detail?: string;
  picked?: boolean;
}

export type MainMenuActionId =
  | 'toggleEnabled'
  | 'reapply'
  | 'selectPreset'
  | 'toggleModules'
  | 'exportProfile'
  | 'importProfile'
  | 'adjustBlur'
  | 'adjustOpacity'
  | 'adjustBorderRadius'
  | 'adjustMotion'
  | 'selectTabStyle'
  | 'selectCursorStyle'
  | 'selectThemeMode'
  | 'moreAppearance'
  | 'manageCustomCss'
  | 'openSettings'
  | 'resetConfig'
  | 'showDiagnostics'
  | 'previewCss';

/** 控制面板主菜单全部动作的标准中文操作名（编译期穷举校验，与命令面板保持一致） */
export const CONTROL_PANEL_ACTION_OPERATION_NAMES: Readonly<
  Record<MainMenuActionId, string>
> = {
  toggleEnabled: COMMAND_OPERATION_NAMES.toggleEnabled,
  reapply: COMMAND_OPERATION_NAMES.reapply,
  selectPreset: COMMAND_OPERATION_NAMES.selectPreset,
  toggleModules: COMMAND_OPERATION_NAMES.toggleModules,
  exportProfile: COMMAND_OPERATION_NAMES.exportProfile,
  importProfile: COMMAND_OPERATION_NAMES.importProfile,
  adjustBlur: '调节毛玻璃模糊度',
  adjustOpacity: '调节背景不透明度',
  adjustBorderRadius: '调节浮层圆角半径',
  adjustMotion: '动效开关与时长倍率',
  selectTabStyle: '切换标签页动效风格',
  selectCursorStyle: '设置光标风格、颜色与宽度',
  selectThemeMode: '切换主题适配模式',
  moreAppearance: '调节更多视觉与排版参数',
  manageCustomCss: COMMAND_OPERATION_NAMES.manageCustomCss,
  openSettings: COMMAND_OPERATION_NAMES.openSettings,
  resetConfig: COMMAND_OPERATION_NAMES.resetConfig,
  showDiagnostics: '查看路径与状态诊断',
  previewCss: COMMAND_OPERATION_NAMES.previewCss,
};

/** 根据主菜单动作 ID 获取对应的标准中文操作名 */
export function getControlPanelActionOperationName(
  actionId: MainMenuActionId,
): string {
  return CONTROL_PANEL_ACTION_OPERATION_NAMES[actionId];
}

export interface MainMenuItem extends MenuQuickPickItem {
  actionId?: MainMenuActionId;
}

export interface PresetMenuItem extends MenuQuickPickItem {
  preset?: StylePreset;
}

export interface ModuleMenuItem extends MenuQuickPickItem {
  mod: ModuleMetadataItem;
}

export interface NumberPresetOption {
  readonly label: string;
  readonly value: number;
}

export interface NumberMenuItem extends MenuQuickPickItem {
  value?: number;
  isCustom?: boolean;
}

export type MotionMenuAction =
  | { readonly type: 'toggleEnabled' }
  | { readonly type: 'setScale'; readonly scale: number }
  | { readonly type: 'customScale' };

export interface MotionMenuItem extends MenuQuickPickItem {
  action?: MotionMenuAction;
}

export interface EnumMenuItem<T extends string> extends MenuQuickPickItem {
  value?: T;
}

export type CursorMenuAction =
  | { readonly type: 'selectStyle'; readonly style: CursorStyle }
  | { readonly type: 'editColor' }
  | { readonly type: 'adjustWidth' }
  | { readonly type: 'toggleGlow' };

export interface CursorMenuItem extends MenuQuickPickItem {
  action?: CursorMenuAction;
}

export type MoreAppearanceActionId =
  | 'adjustListRowBorderRadius'
  | 'adjustBrightness'
  | 'adjustSaturate'
  | 'selectEasing'
  | 'toggleEmojiIndicator'
  | 'editUiFontFamily'
  | 'editHoverFontFamily'
  | 'editKeywordHighlightSelector';

export interface MoreAppearanceMenuItem extends MenuQuickPickItem {
  actionId?: MoreAppearanceActionId;
}

export type DiagnosticsActionId =
  | 'copyPath'
  | 'openCustomCss'
  | 'manageCustomCss'
  | 'previewCss'
  | 'openSettings';

export interface DiagnosticsMenuItem extends MenuQuickPickItem {
  readonly readOnly?: boolean;
  readonly actionId?: DiagnosticsActionId;
}

export type CustomCssMenuActionId =
  | 'openCurrent'
  | 'selectFile'
  | 'createTemplate'
  | 'clearPath';

export interface CustomCssMenuItem extends MenuQuickPickItem {
  readonly actionId?: CustomCssMenuActionId;
}

export interface ExportPathChoiceItem extends MenuQuickPickItem {
  include?: boolean;
}

/** 导入配置档案前的差异确认摘要模型 */
export interface ImportDiffConfirmationView {
  /** 实际将写入的变更配置项数量 */
  readonly changedCount: number;
  /** 本次变更是否涉及内联自定义 CSS 片段 */
  readonly affectsInlineCustomCss: boolean;
  /** 本次变更是否涉及外部自定义 CSS 路径 */
  readonly affectsCustomCssPath: boolean;
  /** 模态确认弹窗主标题文案 */
  readonly message: string;
  /** 模态确认弹窗详细差异与告警摘要 */
  readonly detail: string;
  /** 完成通知或零变更通知中的跳过/无效配置告警摘要（无告警时为 undefined） */
  readonly noticeSummary?: string;
}

/** 配置档案导入无有效变更时的通知级别与文案模型 */
export interface ImportNoChangeNotice {
  readonly level: 'info' | 'warning';
  readonly message: string;
}

function separator(label: string): MenuQuickPickItem {
  return {
    label,
    kind: QUICK_PICK_SEPARATOR_KIND,
  };
}

/**
 * 构造快捷控制面板主菜单项（4 大分组；补齐“更多视觉与动效参数”二级入口，低频 Emoji 开关不再占据顶层）。
 */
export function buildMainMenuItems(params: {
  config: TeririStyleConfig;
  snapshot: InjectionStatusSnapshot;
  pendingReload: boolean;
}): MainMenuItem[] {
  const { config, snapshot, pendingReload } = params;
  const enabledCount = countEnabledModules(config.modules);
  const totalCount = MODULE_METADATA.length;
  const countText = formatModuleCount(enabledCount, totalCount);
  const matchedPreset = detectMatchingPreset(config);
  const pendingSuffix = pendingReload ? '（待重载窗口）' : '';

  const isUnsupportedHost = Boolean(snapshot.unsupportedHost);
  const isEffectivelyEnabled =
    !isUnsupportedHost &&
    config.enabled &&
    snapshot.resolved &&
    snapshot.isPatched;
  const isPathError = !isUnsupportedHost && config.enabled && !snapshot.resolved;
  const isNotInjected =
    !isUnsupportedHost &&
    config.enabled &&
    snapshot.resolved &&
    !snapshot.isPatched;

  let toggleLabel: string;
  let toggleDetail: string;
  let toggleActionId: MainMenuActionId = 'toggleEnabled';
  if (isUnsupportedHost) {
    toggleActionId = 'showDiagnostics';
    toggleLabel = `$(globe) 当前状态：${STATUS_LABELS.unsupportedHost} — 点击查看诊断与预览说明`;
    toggleDetail = `${UNSUPPORTED_WEB_HOST_MESSAGE} 点击进入诊断视图查看说明或预览 CSS。`;
  } else if (isEffectivelyEnabled) {
    toggleLabel = `$(pass-filled) 当前状态：${STATUS_LABELS.enabled} — 点击禁用并还原`;
    toggleDetail = '禁用全局开关并安全还原原始 workbench.html';
  } else if (isPathError) {
    toggleActionId = 'showDiagnostics';
    toggleLabel = `$(error) 当前状态：${STATUS_LABELS.pathError} — 点击进入路径诊断`;
    toggleDetail = '未能探测到 workbench.html，请点击进入路径诊断或在扩展设置中手动指定路径';
  } else if (isNotInjected) {
    toggleLabel = `$(warning) 当前状态：${STATUS_LABELS.notInjected} — 点击立即应用`;
    toggleDetail = '立即按当前配置生成并注入样式到 workbench.html';
  } else {
    toggleLabel = `$(circle-slash) 当前状态：${STATUS_LABELS.disabled} — 点击启用并应用`;
    toggleDetail = '启用全局开关并重新生成注入样式';
  }

  const cursorLabel = getEnumOptionLabel(
    CURSOR_STYLE_OPTIONS,
    config.cursor.style,
  );
  const cursorWidthText = formatNumberUnit(config.cursor.width, 'px');
  const cursorGlowSuffix = config.cursor.glow ? ' · 光晕已启用' : '';
  const cursorDesc =
    config.cursor.style === 'solid'
      ? `${cursorLabel} · ${config.cursor.color} · ${cursorWidthText}${cursorGlowSuffix}`
      : config.cursor.style === 'rainbow'
        ? `${cursorLabel} · ${cursorWidthText}${cursorGlowSuffix}`
        : cursorLabel;

  const easingLabel = getEnumOptionLabel(
    MOTION_EASING_OPTIONS,
    config.motion.easing,
  );

  return [
    separator('当前状态与一键开关'),
    {
      label: toggleLabel,
      description: pendingSuffix,
      detail: toggleDetail,
      actionId: toggleActionId,
    },
    {
      label: '$(refresh) 重新应用样式',
      description: `已启用 ${countText} 个模块`,
      detail: '立即根据当前配置重新生成 CSS 并幂等更新注入',
      actionId: 'reapply',
    },

    separator('预设方案与模块控制'),
    {
      label: '$(sparkle) 切换预设方案',
      description: matchedPreset
        ? `当前：${matchedPreset.name}`
        : '当前：自定义配置',
      detail:
        '在 5 套内置中文预设（均衡默认 / 极致毛玻璃 / 轻量极速 / 静态无动效 / 炫彩经典）间一键切换',
      actionId: 'selectPreset',
    },
    {
      label: '$(checklist) 快速开关样式模块',
      description: `已启用 ${countText}`,
      detail: `多选勾选或取消 ${totalCount} 个 UI 区域的独立样式与动效模块`,
      actionId: 'toggleModules',
    },
    {
      label: '$(export) 导出配置档案 (JSON)',
      detail:
        '将当前样式、动效与模块配置导出为标准 JSON 档案，便于跨设备迁移或共享',
      actionId: 'exportProfile',
    },
    {
      label: '$(cloud-download) 导入配置档案 (JSON)',
      detail:
        '从标准 JSON 档案校验、清洗并批量应用配置（自动保护本机 workbench.html 路径）',
      actionId: 'importProfile',
    },

    separator('常用视觉与动效快捷调节'),
    {
      label: '$(eye) 调节毛玻璃模糊度',
      description: formatNumberUnit(config.visual.blur, 'px'),
      detail: '调整背景模糊半径（范围 0–40px）',
      actionId: 'adjustBlur',
    },
    {
      label: '$(symbol-color) 调节背景不透明度',
      description: formatNumberUnit(config.visual.opacity, ''),
      detail: '调整浮层与弹窗容器不透明度（范围 0–1，越小越通透）',
      actionId: 'adjustOpacity',
    },
    {
      label: '$(symbol-misc) 调节浮层圆角半径',
      description: formatNumberUnit(config.visual.borderRadius, 'px'),
      detail: `调整弹窗、菜单、代码提示框与${HOVER_WIDGET_TERM}圆角（范围 0–28px）`,
      actionId: 'adjustBorderRadius',
    },
    {
      label: '$(play-circle) 动效开关与时长倍率',
      description: config.motion.enabled
        ? `${STATUS_LABELS.enabled} · ${formatNumberUnit(config.motion.durationScale, 'x')}`
        : `${STATUS_LABELS.disabled}（静态模式）`,
      detail: '快速启用/禁用全局动画，或调节动画播放速度倍率（0.2–3.0x）',
      actionId: 'adjustMotion',
    },
    {
      label: '$(browser) 切换标签页动效风格',
      description: getEnumOptionLabel(TAB_STYLE_OPTIONS, config.motion.tabStyle),
      detail: '选择新建标签页时的入场动画（3D 翻转 / 缩放弹出 / 横向滑入）',
      actionId: 'selectTabStyle',
    },
    {
      label: '$(edit) 光标风格、颜色与宽度',
      description: cursorDesc,
      detail: '切换彩虹流光、自定义单色或原生光标，并可直接配置单色颜色、宽度（1–8px）与光晕开关',
      actionId: 'selectCursorStyle',
    },
    {
      label: '$(color-mode) 切换主题适配模式',
      description: getEnumOptionLabel(THEME_MODE_OPTIONS, config.theme.mode),
      detail: '设置毛玻璃色调与阴影的深浅色适配策略（自动 / 深色 / 浅色）',
      actionId: 'selectThemeMode',
    },
    {
      label: '$(sliders) 更多视觉与动效参数',
      description: `列表圆角 ${formatNumberUnit(config.visual.listRowBorderRadius, 'px')} · 亮度 ${formatNumberUnit(config.visual.brightness, '%')} · 饱和度 ${formatNumberUnit(config.visual.saturate, '%')} · ${easingLabel}`,
      detail: '调节列表行圆角、背景亮度与饱和度、动效缓动曲线、侧边栏 Emoji 指示及字体排版参数',
      actionId: 'moreAppearance',
    },

    separator('维护与诊断'),
    {
      label: `$(file-code) ${COMMAND_OPERATION_NAMES.manageCustomCss}`,
      description: config.customCssPath.trim() ? '已配置外部文件' : '未配置',
      detail: '选择已有 CSS 文件、一键新建带变量注释的模板、打开当前文件或清空外部路径',
      actionId: 'manageCustomCss',
    },
    {
      label: `$(gear) ${BUTTON_LABELS.openSettings}`,
      detail: '在 VS Code 设置界面中浏览并调整全部配置项',
      actionId: 'openSettings',
    },
    {
      label: '$(discard) 恢复默认配置',
      detail: '将所有样式配置重置为初始默认值并重新应用',
      actionId: 'resetConfig',
    },
    {
      label: '$(info) 查看 workbench.html 路径与注入状态',
      description: isUnsupportedHost
        ? STATUS_LABELS.unsupportedHost
        : isPathError
          ? STATUS_LABELS.pathError
          : undefined,
      detail: '诊断当前探测到的目标文件路径、注入标记与纯净备份状态',
      actionId: 'showDiagnostics',
    },
    {
      label: '$(code) 预览当前生成的 CSS',
      detail: '在新编辑器标签页中查看当前配置生成的完整 CSS（不修改 workbench.html）',
      actionId: 'previewCss',
    },
  ];
}

/**
 * 根据当前全局开关与重载策略生成状态感知的预设选择占位文案。
 */
export function buildPresetPlaceholder(config: TeririStyleConfig): string {
  if (!config.enabled) {
    return '选择一套预设方案（当前全局开关已禁用，将仅保存配置，待启用后生效）';
  }
  if (config.reloadStrategy === 'auto') {
    return '选择一套预设方案并立即应用（将批量写入对应参数并自动重载窗口）';
  }
  if (config.reloadStrategy === 'none') {
    return '选择一套预设方案并立即应用（将批量写入对应参数，需稍后手动重载窗口生效）';
  }
  return '选择一套预设方案并立即应用（将批量写入对应参数并提示重载）';
}

/** 构造预设选择子菜单项（统一 $(check) / $(sparkle) 图标列对齐） */
export function buildPresetMenuItems(
  currentPresetId: string | undefined,
): PresetMenuItem[] {
  return [
    separator('内置预设方案（5 套）'),
    ...STYLE_PRESETS.map((preset) => ({
      label:
        currentPresetId === preset.id
          ? `$(check) ${preset.name}`
          : `$(sparkle) ${preset.name}`,
      description: currentPresetId === preset.id ? '当前已应用' : preset.summary,
      detail: preset.detail,
      preset,
    })),
  ];
}

/** 构造 15 个 UI 区域模块多选列表项（不暴露内部 configKey） */
export function buildModuleMenuItems(
  config: TeririStyleConfig,
): ModuleMenuItem[] {
  return MODULE_METADATA.map((mod) => ({
    label: mod.label,
    description: formatToggleStatus(config.modules[mod.key]),
    detail: mod.description,
    picked: config.modules[mod.key],
    mod,
  }));
}

/**
 * 构造数值调节子菜单项：
 * - 推荐档位区使用 $(check) / $(circle-outline) 保证所有列表项文字左边缘严格对齐；
 * - 推荐档位与自定义输入项之间使用 Separator 分组。
 */
export function buildNumberMenuItems(opts: {
  unit: string;
  min: number;
  max: number;
  current: number;
  presets: readonly NumberPresetOption[];
}): NumberMenuItem[] {
  return [
    separator('推荐档位'),
    ...opts.presets.map((p) => {
      const isCurrent = p.value === opts.current;
      return {
        label: isCurrent ? `$(check) ${p.label}` : `$(circle-outline) ${p.label}`,
        description: isCurrent ? '当前值' : undefined,
        value: p.value,
      };
    }),
    separator('自定义数值'),
    {
      label: '$(edit) 自定义数值…',
      description: `当前：${formatNumberUnit(opts.current, opts.unit)}（范围 ${opts.min}–${formatNumberUnit(opts.max, opts.unit)}）`,
      isCustom: true,
    },
  ];
}

/**
 * 构造动效开关与时长倍率子菜单项：
 * - 分为“全局动效开关”、“推荐速度档位”与“自定义倍率”三组；
 * - 当前生效档位使用 $(check)，非当前档位统一使用 $(dashboard)；
 * - 全部 4 个推荐档位（含 0.75x）均具备完整中文说明。
 */
export function buildMotionMenuItems(
  config: TeririStyleConfig,
): MotionMenuItem[] {
  const speedPresets: ReadonlyArray<{
    scale: number;
    label: string;
    note: string;
  }> = [
    { scale: 0.5, label: '极速动画 (0.5x)', note: '更短时长，响应更干脆' },
    { scale: 0.75, label: '轻快动画 (0.75x)', note: '轻快流畅，兼顾细腻感' },
    { scale: 1, label: '标准速度 (1.0x)', note: '默认推荐速度' },
    { scale: 1.35, label: '舒缓流畅 (1.35x)', note: '动效过渡更从容' },
  ];

  return [
    separator('全局动效开关'),
    {
      label: config.motion.enabled
        ? '$(debug-pause) 禁用全部动效（切换为静态模式）'
        : '$(play) 启用全部动效',
      description: `当前${formatToggleStatus(config.motion.enabled)}`,
      detail: config.motion.enabled
        ? '关闭全部过渡与关键帧动画，仅保留静态毛玻璃与圆角样式'
        : '恢复过渡与关键帧交互动效',
      action: { type: 'toggleEnabled' },
    },
    separator('推荐速度档位'),
    ...speedPresets.map((preset) => {
      const isCurrent =
        config.motion.enabled && config.motion.durationScale === preset.scale;
      return {
        label: isCurrent
          ? `$(check) ${preset.label}`
          : `$(dashboard) ${preset.label}`,
        description: isCurrent ? '当前档位' : preset.note,
        action: { type: 'setScale' as const, scale: preset.scale },
      };
    }),
    separator('自定义倍率'),
    {
      label: '$(edit) 自定义时长倍率…',
      description: `当前：${formatNumberUnit(config.motion.durationScale, 'x')}（范围 0.2–3.0x）`,
      action: { type: 'customScale' },
    },
  ];
}

/**
 * 构造通用枚举选择子菜单项（用于标签页动效、主题模式与缓动曲线）：
 * - 当前项使用 $(check)，非当前项统一使用 $(circle-outline)；
 * - 每项均带完整中文 detail 说明。
 */
export function buildEnumMenuItems<T extends string>(
  sectionTitle: string,
  options: readonly EnumOptionCopy<T>[],
  currentValue: T,
  currentBadge: string,
): EnumMenuItem<T>[] {
  return [
    separator(sectionTitle),
    ...options.map((opt) => {
      const isCurrent = opt.value === currentValue;
      return {
        label: isCurrent
          ? `$(check) ${opt.label}`
          : `$(circle-outline) ${opt.label}`,
        description: isCurrent ? currentBadge : undefined,
        detail: opt.detail,
        value: opt.value,
      };
    }),
  ];
}

/**
 * 构造光标视觉风格、单色颜色、宽度与光晕联动子菜单项：
 * - 分组 1：光标视觉风格（含完整中文 detail 与 $(check) / $(circle-outline) 对齐）；
 * - 分组 2：光标颜色、宽度与光晕微调（显示当前色值、像素宽度与光晕启用状态）。
 */
export function buildCursorMenuItems(
  config: TeririStyleConfig,
): CursorMenuItem[] {
  const isCustomStyle = config.cursor.style !== 'default';
  return [
    separator('光标视觉风格'),
    ...CURSOR_STYLE_OPTIONS.map((opt) => {
      const isCurrent = opt.value === config.cursor.style;
      return {
        label: isCurrent
          ? `$(check) ${opt.label}`
          : `$(circle-outline) ${opt.label}`,
        description: isCurrent ? '当前风格' : undefined,
        detail: opt.detail,
        action: { type: 'selectStyle' as const, style: opt.value },
      };
    }),
    separator('光标颜色、宽度与光晕'),
    {
      label: '$(symbol-color) 设置单色光标颜色',
      description: `当前：${config.cursor.color}`,
      detail:
        config.cursor.style === 'solid'
          ? '修改自定义单色光标的 CSS 颜色值（支持十六进制、RGB/HSL 或标准命名色）'
          : '配置自定义单色光标颜色值（将在切换为自定义单色风格 solid 时生效）',
      action: { type: 'editColor' },
    },
    {
      label: '$(horizontal-rule) 调节光标宽度',
      description: `当前：${formatNumberUnit(config.cursor.width, 'px')}`,
      detail: isCustomStyle
        ? '调整线形光标像素宽度（范围 1–8px，不影响空心框与块状光标原生几何尺寸）'
        : '调整线形光标像素宽度（范围 1–8px，将在非原生光标风格下生效）',
      action: { type: 'adjustWidth' },
    },
    {
      label: config.cursor.glow
        ? '$(sparkle) 关闭光标光晕效果'
        : '$(sparkle) 启用光标光晕效果',
      description: `当前${formatToggleStatus(config.cursor.glow)}`,
      detail: isCustomStyle
        ? '一键开启或关闭光标柔和外发光光晕（高对比度主题下自动隐藏以保障可读性）'
        : '一键开启或关闭光标柔和外发光光晕（将在非原生光标风格下生效）',
      action: { type: 'toggleGlow' },
    },
  ];
}

/**
 * 构造“更多视觉与动效参数”二级子菜单项：
 * - 收拢列表行圆角、亮度、饱和度、缓动曲线、低频侧边栏 Emoji 指示器以及 3 项字体与排版配置。
 */
export function buildMoreAppearanceMenuItems(
  config: TeririStyleConfig,
): MoreAppearanceMenuItem[] {
  return [
    separator('视觉增强参数'),
    {
      label: '$(list-flat) 调节列表行圆角半径',
      description: formatNumberUnit(config.visual.listRowBorderRadius, 'px'),
      detail: '调整资源管理器文件项与命令面板选项等列表行圆角（范围 0–16px）',
      actionId: 'adjustListRowBorderRadius',
    },
    {
      label: '$(lightbulb) 调节毛玻璃背景亮度',
      description: formatNumberUnit(config.visual.brightness, '%'),
      detail: '调整毛玻璃背景亮度百分比（范围 50–200%，100% 为原始亮度）',
      actionId: 'adjustBrightness',
    },
    {
      label: '$(paintcan) 调节毛玻璃背景饱和度',
      description: formatNumberUnit(config.visual.saturate, '%'),
      detail: '调整毛玻璃背景饱和度百分比（范围 50–250%，100% 为原始饱和度）',
      actionId: 'adjustSaturate',
    },
    separator('动效与侧边栏微调'),
    {
      label: '$(pulse) 切换动效缓动曲线',
      description: getEnumOptionLabel(
        MOTION_EASING_OPTIONS,
        config.motion.easing,
      ),
      detail: '设置窗口过渡、浮层入场与控件交互的缓动曲线预设',
      actionId: 'selectEasing',
    },
    {
      label: '$(smiley) 切换侧边栏 Emoji 指示图标',
      description: config.sidebar.showEmojiIndicator
        ? `${STATUS_LABELS.enabled}（🔍 / 👈）`
        : `${STATUS_LABELS.disabled}（简洁对齐）`,
      detail: '控制在资源管理器选中或悬停文件项右侧是否显示经典 Emoji 指示图标',
      actionId: 'toggleEmojiIndicator',
    },
    separator('字体与排版个性化'),
    {
      label: '$(text-size) 设置主界面字体族',
      description: config.typography.uiFontFamily || '系统默认',
      detail: '自定义 VS Code 主界面字体族；留空恢复系统默认字体',
      actionId: 'editUiFontFamily',
    },
    {
      label: `$(symbol-text) 设置${HOVER_WIDGET_TERM}字体族`,
      description: config.typography.hoverFontFamily || '继承原生字体',
      detail: `自定义代码${HOVER_WIDGET_TERM}字体族；留空继承 VS Code 原生字体`,
      actionId: 'editHoverFontFamily',
    },
    {
      label: '$(symbol-keyword) 设置关键字高亮选择器',
      description: config.typography.keywordHighlightSelector || '已禁用',
      detail: '设置关键字高亮光效对应的 Token CSS 选择器（如 span.mtk8）；留空可禁用',
      actionId: 'editKeywordHighlightSelector',
    },
  ];
}

/**
 * 构造注入路径与状态诊断面板顶部占位文案：
 * 明确区分浏览器 Web 宿主、已探测到目标路径与未探测到路径三种场景。
 */
export function buildDiagnosticsPlaceholder(
  snapshot: InjectionStatusSnapshot,
): string {
  if (snapshot.unsupportedHost) {
    return '当前为浏览器 Web 宿主，暂不支持本地样式注入；可在下方预览 CSS 或打开扩展设置';
  }
  if (snapshot.resolved) {
    return '上方为只读诊断状态，下方可执行复制路径、管理外部自定义 CSS、预览 CSS 或打开扩展设置';
  }
  return '未探测到 workbench.html，请选择下方“打开扩展设置”手动指定路径';
}

/**
 * 构造注入路径与状态诊断子菜单项：
 * - 分组 1“目标文件与注入状态”（只读状态项，含 workbench.html 注入状态、全局开关与外部自定义 CSS 状态）；
 * - 分组 2“快捷诊断操作”（复制路径、预览 CSS、打开扩展设置）。
 */
export function buildDiagnosticsMenuItems(params: {
  config: TeririStyleConfig;
  snapshot: InjectionStatusSnapshot;
  pendingReload: boolean;
  customCssSnapshot?: CustomCssStatusSnapshot;
}): DiagnosticsMenuItem[] {
  const { config, snapshot, pendingReload, customCssSnapshot } = params;
  const enabledCount = countEnabledModules(config.modules);
  const countText = formatModuleCount(enabledCount, MODULE_METADATA.length);

  const statusItems: DiagnosticsMenuItem[] = [];

  if (snapshot.unsupportedHost) {
    statusItems.push({
      label: `$(globe) 运行宿主状态：${STATUS_LABELS.unsupportedHost}`,
      description: '只读状态',
      detail: snapshot.errorMessage || UNSUPPORTED_WEB_HOST_MESSAGE,
      readOnly: true,
    });
  } else if (!snapshot.resolved) {
    statusItems.push({
      label: `$(error) 路径探测状态：${STATUS_LABELS.pathError}`,
      description: '只读状态',
      detail: snapshot.errorMessage
        ? `未探测到 workbench.html：${snapshot.errorMessage}`
        : '未探测到 workbench.html，请在扩展设置中手动指定安装目录或文件路径',
      readOnly: true,
    });
  } else {
    statusItems.push(
      {
        label: '$(search) 路径探测来源',
        description: snapshot.source
          ? PATH_SOURCE_LABELS[snapshot.source]
          : '未知',
        detail: snapshot.targetPath,
        readOnly: true,
      },
      {
        label: snapshot.isPatched
          ? `$(pass-filled) 注入状态：${STATUS_LABELS.injected}`
          : `$(circle-outline) 注入状态：${STATUS_LABELS.notInjected}`,
        description: pendingReload ? '存在待重载更改' : '与当前磁盘一致',
        readOnly: true,
      },
      {
        label: snapshot.hasBackup
          ? '$(shield) 纯净备份文件：已存在 (.teriri-backup)'
          : '$(info) 纯净备份文件：尚未创建',
        description: snapshot.hasBackup ? '支持一键安全还原' : '首次注入时将自动创建',
        readOnly: true,
      },
    );
  }

  statusItems.push({
    label: `$(checklist) 全局开关：${formatToggleStatus(config.enabled)}`,
    description: `已启用模块：${countText}`,
    detail: `配置自动联动：${formatToggleStatus(config.autoApplyOnConfigChange)}`,
    readOnly: true,
  });

  if (customCssSnapshot) {
    if (!customCssSnapshot.configured) {
      statusItems.push({
        label: '$(file-code) 外部自定义 CSS：未配置',
        description: CUSTOM_CSS_WATCHER_STATUS_LABELS[customCssSnapshot.watcherStatus],
        readOnly: true,
      });
    } else {
      const watcherBaseLabel =
        CUSTOM_CSS_WATCHER_STATUS_LABELS[customCssSnapshot.watcherStatus];
      const watcherStatusLabel =
        customCssSnapshot.watcherStatus === 'retrying' &&
        customCssSnapshot.retryCount > 0
          ? `${watcherBaseLabel}（第 ${customCssSnapshot.retryCount} 次）`
          : watcherBaseLabel;

      const readabilityLabel = !customCssSnapshot.pathValid
        ? '路径无效'
        : customCssSnapshot.readable
          ? '文件可读'
          : '文件不可读';
      const statusIcon =
        !customCssSnapshot.pathValid ||
        customCssSnapshot.watcherStatus === 'error'
          ? '$(error)'
          : !customCssSnapshot.readable ||
              customCssSnapshot.watcherStatus === 'retrying'
            ? '$(warning)'
            : '$(pass-filled)';

      const pathSegments: string[] = [];
      const displayPath =
        customCssSnapshot.resolvedPath ?? customCssSnapshot.configuredPath;
      if (displayPath) {
        pathSegments.push(`解析路径：${displayPath}`);
      }
      if (
        customCssSnapshot.realTargetPath &&
        customCssSnapshot.realTargetPath !== displayPath
      ) {
        pathSegments.push(`真实目标：${customCssSnapshot.realTargetPath}`);
      }

      statusItems.push({
        label: `${statusIcon} 外部自定义 CSS：${readabilityLabel}`,
        description: `监听状态：${watcherStatusLabel}`,
        detail: pathSegments.join(' ｜ ') || undefined,
        readOnly: true,
      });

      if (customCssSnapshot.lastError) {
        statusItems.push({
          label: '$(warning) 外部自定义 CSS 最近异常',
          description: watcherStatusLabel,
          detail: customCssSnapshot.lastError,
          readOnly: true,
        });
      }
    }
  }

  const actionItems: DiagnosticsMenuItem[] = [];
  if (snapshot.resolved && snapshot.targetPath) {
    actionItems.push({
      label: '$(copy) 复制目标 workbench.html 路径',
      description: '点击复制到剪贴板',
      detail: snapshot.targetPath,
      actionId: 'copyPath',
    });
  }
  if (!snapshot.unsupportedHost) {
    if (
      customCssSnapshot?.configured &&
      customCssSnapshot.pathValid &&
      customCssSnapshot.readable
    ) {
      actionItems.push({
        label: '$(go-to-file) 打开当前外部自定义 CSS 文件',
        description: '在编辑器中直接打开',
        detail:
          customCssSnapshot.realTargetPath ??
          customCssSnapshot.resolvedPath ??
          customCssSnapshot.configuredPath,
        actionId: 'openCustomCss',
      });
    }
    actionItems.push({
      label: `$(file-code) ${COMMAND_OPERATION_NAMES.manageCustomCss}`,
      detail: '选择已有 CSS 文件、一键新建模板、打开当前文件或清空外部路径',
      actionId: 'manageCustomCss',
    });
  }
  actionItems.push(
    {
      label: '$(code) 预览当前生成的 CSS',
      detail: '在新编辑器标签页中查看当前配置生成的完整 CSS（不修改 workbench.html）',
      actionId: 'previewCss',
    },
    {
      label: `$(gear) ${BUTTON_LABELS.openSettings}`,
      detail: '修改自定义路径、重载策略或自动联动选项',
      actionId: 'openSettings',
    },
  );

  return [
    separator('目标文件与注入状态'),
    ...statusItems,
    separator('快捷诊断操作'),
    ...actionItems,
  ];
}

/**
 * 构造“管理外部自定义 CSS”快捷工作流菜单项（不暴露内部配置键名）。
 */
export function buildCustomCssMenuItems(
  customCssSnapshot: CustomCssStatusSnapshot,
): CustomCssMenuItem[] {
  const items: CustomCssMenuItem[] = [separator('外部自定义 CSS 快捷操作')];

  if (customCssSnapshot.configured) {
    const displayPath =
      customCssSnapshot.realTargetPath ??
      customCssSnapshot.resolvedPath ??
      customCssSnapshot.configuredPath ??
      '';
    const openDesc = !customCssSnapshot.pathValid
      ? '路径无效'
      : customCssSnapshot.readable
        ? '文件可读 · 点击编辑'
        : '文件缺失或不可读';
    items.push({
      label: '$(go-to-file) 打开当前外部自定义 CSS 文件',
      description: openDesc,
      detail: displayPath || undefined,
      actionId: 'openCurrent',
    });
  }

  items.push(
    {
      label: '$(folder-opened) 选择已有外部自定义 CSS 文件',
      detail: '浏览并绑定本地 .css 文件，保存文件后支持聚焦窗口自动防抖联动',
      actionId: 'selectFile',
    },
    {
      label: '$(new-file) 新建外部自定义 CSS 模板并绑定',
      detail: '生成含公共样式变量注释与示例规则的标准中文模板并立即在编辑器打开',
      actionId: 'createTemplate',
    },
  );

  if (customCssSnapshot.configured) {
    items.push({
      label: '$(trash) 清空外部自定义 CSS 路径',
      description: '解除当前绑定',
      detail: '清空已绑定的外部样式路径并按当前配置重新生成样式（不删除磁盘文件）',
      actionId: 'clearPath',
    });
  }

  return items;
}

/** 构造导出配置档案时的外部路径包含选项（不暴露原始配置键名） */
export function buildExportPathChoiceItems(
  customCssPath: string,
): ExportPathChoiceItem[] {
  return [
    separator('外部自定义 CSS 路径处理方式'),
    {
      label: '$(shield) 不包含本地外部自定义 CSS 路径（推荐）',
      description: '适合跨设备或团队共享，避免暴露本机路径',
      include: false,
    },
    {
      label: '$(file-code) 包含当前外部自定义 CSS 路径',
      description: customCssPath,
      include: true,
    },
  ];
}

/** 构造导入配置档案时的外部路径包含选项（与导出对称，默认跳过以防跨设备污染） */
export function buildImportPathChoiceItems(
  customCssPath: string,
): ExportPathChoiceItem[] {
  return [
    separator('外部自定义 CSS 路径处理方式'),
    {
      label: '$(shield) 跳过档案中的外部自定义 CSS 路径（推荐）',
      description: '保留本机当前外部样式路径，防止跨设备路径污染',
      include: false,
    },
    {
      label: '$(file-code) 一并导入外部自定义 CSS 路径',
      description: customCssPath,
      include: true,
    },
  ];
}

/** 构造导入配置档案校验告警摘要（跳过未知/受保护键与拦截无效取值） */
function buildProfileNoticeSummary(
  parsed: ParsedProfileResult,
): string | undefined {
  const noticeParts: string[] = [];
  if (parsed.ignoredKeys.length > 0) {
    noticeParts.push(
      `已自动跳过 ${parsed.ignoredKeys.length} 项受保护本机路径或未知配置`,
    );
  }
  if (parsed.invalidKeys.length > 0) {
    noticeParts.push(
      `已拦截 ${parsed.invalidKeys.length} 项类型或取值无效的配置（已保留本机原值）`,
    );
  }
  return noticeParts.length > 0 ? `${noticeParts.join('；')}。` : undefined;
}

/**
 * 构造配置档案导入无有效变更（changedCount === 0）时的通知级别与文案：
 * - 存在非法配置被拦截时降级为 warning，明确说明未产生有效变更，避免误报“完全一致”；
 * - 无非法配置时使用 info，并补齐句末句号；所有附加提示以自然句号衔接，避免中文括号嵌套。
 */
export function buildImportNoChangeNotice(
  parsed: ParsedProfileResult,
): ImportNoChangeNotice {
  const noticeSummary = buildProfileNoticeSummary(parsed);
  if (parsed.invalidKeys.length > 0) {
    return {
      level: 'warning',
      message: noticeSummary
        ? `导入的配置档案未产生有效变更，未写入本机配置。${noticeSummary}`
        : '导入的配置档案未产生有效变更，未写入本机配置。',
    };
  }
  return {
    level: 'info',
    message: noticeSummary
      ? `导入的配置档案与当前本机配置完全一致，无需写入变更。${noticeSummary}`
      : '导入的配置档案与当前本机配置完全一致，无需写入变更。',
  };
}

/** 构造导入配置档案前的差异确认摘要（不暴露内部配置键名） */
export function buildImportDiffConfirmation(
  parsed: ParsedProfileResult,
): ImportDiffConfirmationView {
  const changedCount = parsed.changedKeys.length;
  const affectsInlineCustomCss = parsed.changedKeys.includes('customCss');
  const affectsCustomCssPath = parsed.changedKeys.includes('customCssPath');
  const noticeSummary = buildProfileNoticeSummary(parsed);

  const detailLines: string[] = [
    `实际变更项数：${changedCount} 项（与本机一致的配置项将自动跳过写入）。`,
    `是否修改${EXTRA_SECTION_LABELS.customCssInline}：${affectsInlineCustomCss ? '是（将覆盖当前内联 CSS）' : '否'}`,
    `是否修改外部自定义 CSS 路径：${
      affectsCustomCssPath
        ? `是（${String(parsed.settingsToApply.customCssPath ?? '') || '将清空'}）`
        : '否'
    }`,
  ];

  if (noticeSummary) {
    detailLines.push(`校验提醒：${noticeSummary}`);
  }

  return {
    changedCount,
    affectsInlineCustomCss,
    affectsCustomCssPath,
    message: `确认导入该配置档案并应用 ${changedCount} 项实际变更吗？`,
    detail: detailLines.join('\n'),
    noticeSummary,
  };
}

/** 预设数值档位表（集中定义，确保单位排版统一无空格） */
export const BLUR_PRESETS: readonly NumberPresetOption[] = [
  { label: '0px（关闭模糊）', value: 0 },
  { label: '6px（轻度模糊 · 轻量极速）', value: 6 },
  { label: '12px（均衡默认）', value: 12 },
  { label: '18px（明显毛玻璃）', value: 18 },
  { label: '24px（极致毛玻璃）', value: 24 },
  { label: '32px（重度磨砂）', value: 32 },
] as const;

export const OPACITY_PRESETS: readonly NumberPresetOption[] = [
  { label: '0.08（极度通透）', value: 0.08 },
  { label: '0.12（极致毛玻璃）', value: 0.12 },
  { label: '0.2（均衡默认）', value: 0.2 },
  { label: '0.35（适中可读）', value: 0.35 },
  { label: '0.5（半透明偏实）', value: 0.5 },
  { label: '0.75（高对比度）', value: 0.75 },
] as const;

export const BORDER_RADIUS_PRESETS: readonly NumberPresetOption[] = [
  { label: '0px（直角风格）', value: 0 },
  { label: '6px（微圆角）', value: 6 },
  { label: '12px（均衡默认）', value: 12 },
  { label: '16px（柔和圆角）', value: 16 },
  { label: '20px（大圆角）', value: 20 },
  { label: '24px（极致圆润）', value: 24 },
] as const;

export const LIST_ROW_BORDER_RADIUS_PRESETS: readonly NumberPresetOption[] = [
  { label: '0px（直角列表）', value: 0 },
  { label: '2px（极微圆角）', value: 2 },
  { label: '4px（均衡默认）', value: 4 },
  { label: '6px（轻柔圆角）', value: 6 },
  { label: '8px（现代卡片感）', value: 8 },
  { label: '12px（大圆角）', value: 12 },
  { label: '16px（最大圆角）', value: 16 },
] as const;

export const BRIGHTNESS_PRESETS: readonly NumberPresetOption[] = [
  { label: '85%（偏暗柔和）', value: 85 },
  { label: '100%（原始亮度）', value: 100 },
  { label: '115%（微亮通透）', value: 115 },
  { label: '120%（均衡默认）', value: 120 },
  { label: '135%（明亮清新）', value: 135 },
  { label: '150%（高亮度）', value: 150 },
] as const;

export const SATURATE_PRESETS: readonly NumberPresetOption[] = [
  { label: '80%（低饱和素雅）', value: 80 },
  { label: '100%（原始饱和度）', value: 100 },
  { label: '120%（均衡默认）', value: 120 },
  { label: '140%（炫彩鲜明）', value: 140 },
  { label: '150%（极致毛玻璃）', value: 150 },
  { label: '180%（高饱和浓彩）', value: 180 },
] as const;

export const CURSOR_WIDTH_PRESETS: readonly NumberPresetOption[] = [
  { label: '1px（极细线形）', value: 1 },
  { label: '2px（均衡默认）', value: 2 },
  { label: '3px（清晰加粗 · 极致毛玻璃）', value: 3 },
  { label: '4px（醒目高亮 · 炫彩经典）', value: 4 },
  { label: '6px（宽幅光标）', value: 6 },
  { label: '8px（最大宽度）', value: 8 },
] as const;

export type { MotionEasing, TabAnimationStyle, ThemeMode };
