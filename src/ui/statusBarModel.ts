import * as path from 'path';
import {
  InjectionStatusSnapshot,
  TeririStyleConfig,
} from '../types';
import {
  countEnabledModules,
  detectMatchingPreset,
  MODULE_METADATA,
} from '../config/presets';
import {
  BRAND_FULL_NAME,
  formatModuleCount,
  formatStatusBarText,
  formatToggleStatus,
  STATUS_LABELS,
  UNSUPPORTED_WEB_HOST_MESSAGE,
} from './copy';

export type StatusBarState =
  | 'enabled'
  | 'notInjected'
  | 'disabled'
  | 'pendingReload'
  | 'unsupportedHost'
  | 'error';

export type StatusBarBackgroundToken =
  | 'statusBarItem.errorBackground'
  | 'statusBarItem.warningBackground'
  | undefined;

export interface StatusBarViewModel {
  visible: boolean;
  state: StatusBarState;
  text: string;
  tooltipLines: string[];
}

/**
 * 纯函数：将状态栏状态映射为对应的 VS Code ThemeColor 背景令牌。
 * - `error`：路径探测失败，使用错误背景高亮；
 * - `pendingReload` / `notInjected` / `unsupportedHost`：待重载、未注入或不支持 Web 宿主告警态，使用警告背景高亮；
 * - `enabled` / `disabled`：常态无背景高亮。
 */
export function getStatusBarBackgroundToken(
  state: StatusBarState,
): StatusBarBackgroundToken {
  if (state === 'error') {
    return 'statusBarItem.errorBackground';
  }
  if (
    state === 'pendingReload' ||
    state === 'notInjected' ||
    state === 'unsupportedHost'
  ) {
    return 'statusBarItem.warningBackground';
  }
  return undefined;
}

/**
 * 纯函数：根据当前配置、注入快照与待重载标记构建状态栏展示模型（便于单元测试）。
 */
export function buildStatusBarViewModel(params: {
  config: TeririStyleConfig;
  snapshot: InjectionStatusSnapshot;
  pendingReload: boolean;
}): StatusBarViewModel {
  const { config, snapshot, pendingReload } = params;
  const enabledCount = countEnabledModules(config.modules);
  const totalCount = MODULE_METADATA.length;
  const matchedPreset = detectMatchingPreset(config);

  let state: StatusBarState;
  let text: string;
  let stateLabel: string;

  if (snapshot.unsupportedHost) {
    state = 'unsupportedHost';
    text = formatStatusBarText('$(globe)', STATUS_LABELS.unsupportedHost);
    stateLabel = `${STATUS_LABELS.unsupportedHost}（仅支持本地桌面版编辑器）`;
  } else if (config.enabled && !snapshot.resolved) {
    state = 'error';
    text = formatStatusBarText('$(error)', STATUS_LABELS.pathError);
    stateLabel = `${STATUS_LABELS.pathError}（未探测到 workbench.html，请检查路径设置）`;
  } else if (pendingReload) {
    state = 'pendingReload';
    text = formatStatusBarText('$(refresh)', STATUS_LABELS.pendingReload);
    if (!config.enabled && !snapshot.isPatched) {
      stateLabel = `${STATUS_LABELS.pendingReload}（样式已还原，需重载窗口生效）`;
    } else if (config.enabled && snapshot.isPatched) {
      stateLabel = `${STATUS_LABELS.pendingReload}（样式已写入，需重载窗口生效）`;
    } else {
      stateLabel = `${STATUS_LABELS.pendingReload}（样式变更已提交，需重载窗口生效）`;
    }
  } else if (config.enabled) {
    if (snapshot.isPatched) {
      state = 'enabled';
      text = formatStatusBarText('$(sparkle)', STATUS_LABELS.enabled);
      stateLabel = STATUS_LABELS.enabled;
    } else {
      state = 'notInjected';
      text = formatStatusBarText('$(warning)', STATUS_LABELS.notInjected);
      stateLabel = `${STATUS_LABELS.notInjected}（配置已启用，点击立即应用样式）`;
    }
  } else {
    state = 'disabled';
    text = formatStatusBarText('$(circle-slash)', STATUS_LABELS.disabled);
    stateLabel = STATUS_LABELS.disabled;
  }

  let injectionText: string;
  if (snapshot.unsupportedHost) {
    injectionText = snapshot.errorMessage || UNSUPPORTED_WEB_HOST_MESSAGE;
  } else if (!snapshot.resolved) {
    injectionText = `未探测到 workbench.html${snapshot.errorMessage ? `（${snapshot.errorMessage}）` : ''}`;
  } else {
    const fileName = snapshot.targetPath
      ? path.basename(snapshot.targetPath)
      : 'workbench.html';
    injectionText = snapshot.isPatched
      ? `${STATUS_LABELS.injected}（${fileName}）`
      : `${STATUS_LABELS.notInjected}（${fileName}）`;
  }

  const tooltipLines = [
    `**${BRAND_FULL_NAME}**`,
    `- 当前状态：${stateLabel}`,
    `- 预设方案：${matchedPreset ? matchedPreset.name : '自定义配置'}`,
    `- 已启用模块：${formatModuleCount(enabledCount, totalCount)}`,
    `- 注入状态：${injectionText}`,
    `- 配置自动联动：${formatToggleStatus(config.autoApplyOnConfigChange)}`,
    '',
    '点击打开快捷控制面板',
  ];

  return {
    visible: config.ui.showStatusBar,
    state,
    text,
    tooltipLines,
  };
}
