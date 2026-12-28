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

export type StatusBarState = 'enabled' | 'notInjected' | 'disabled' | 'pendingReload';

export interface StatusBarViewModel {
  visible: boolean;
  state: StatusBarState;
  text: string;
  tooltipLines: string[];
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

  if (pendingReload) {
    state = 'pendingReload';
    text = '$(refresh) Teriri: 待重载';
    stateLabel = '待重载（样式已写入，需重载窗口生效）';
  } else if (config.enabled) {
    if (snapshot.resolved && snapshot.isPatched) {
      state = 'enabled';
      text = '$(sparkle) Teriri: 已启用';
      stateLabel = '已启用';
    } else {
      state = 'notInjected';
      text = '$(warning) Teriri: 未注入';
      stateLabel = snapshot.resolved
        ? '已开启配置，但尚未注入（点击应用样式）'
        : '已开启配置，但未探测到 workbench.html（请检查路径设置）';
    }
  } else {
    state = 'disabled';
    text = '$(circle-slash) Teriri: 已禁用';
    stateLabel = '已禁用';
  }

  let injectionText: string;
  if (!snapshot.resolved) {
    injectionText = `未探测到 workbench.html${snapshot.errorMessage ? `（${snapshot.errorMessage}）` : ''}`;
  } else {
    const fileName = snapshot.targetPath
      ? path.basename(snapshot.targetPath)
      : 'workbench.html';
    injectionText = snapshot.isPatched
      ? `已注入（${fileName}）`
      : `未注入（${fileName}）`;
  }

  const tooltipLines = [
    '**Teriri Custom Style**',
    `- 当前状态：${stateLabel}`,
    `- 预设方案：${matchedPreset ? matchedPreset.name : '自定义配置'}`,
    `- 已启用模块：${enabledCount} / ${totalCount}`,
    `- 注入状态：${injectionText}`,
    `- 配置自动联动：${config.autoApplyOnConfigChange ? '已开启' : '已关闭'}`,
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
