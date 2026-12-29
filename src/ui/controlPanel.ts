import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  detectMatchingPreset,
  MODULE_METADATA,
} from '../config/presets';
import {
  inspectProfileJson,
  parseProfileJson,
  serializeProfile,
} from '../config/profile';
import { StyleService } from '../services/styleService';
import {
  MotionEasing,
  TabAnimationStyle,
  ThemeMode,
} from '../types';
import {
  BUTTON_LABELS,
  CURSOR_STYLE_OPTIONS,
  formatNotification,
  formatNumberUnit,
  formatTitle,
  getEnumOptionLabel,
  MOTION_EASING_OPTIONS,
  TAB_STYLE_OPTIONS,
  THEME_MODE_OPTIONS,
} from './copy';
import {
  BLUR_PRESETS,
  BORDER_RADIUS_PRESETS,
  BRIGHTNESS_PRESETS,
  buildCursorMenuItems,
  buildDiagnosticsMenuItems,
  buildDiagnosticsPlaceholder,
  buildEnumMenuItems,
  buildExportPathChoiceItems,
  buildImportDiffConfirmation,
  buildImportNoChangeNotice,
  buildImportPathChoiceItems,
  buildMainMenuItems,
  buildModuleMenuItems,
  buildMoreAppearanceMenuItems,
  buildMotionMenuItems,
  buildNumberMenuItems,
  buildPresetMenuItems,
  CURSOR_WIDTH_PRESETS,
  NumberPresetOption,
  OPACITY_PRESETS,
  SATURATE_PRESETS,
} from './controlPanelModel';
import {
  parseValidatedCssColorInput,
  parseValidatedNumberInput,
  validateCssColorInput,
  validateNumberInput,
} from './inputValidation';
import {
  showMultiQuickPick,
  showSingleQuickPick,
  showValidatedInputBox,
} from './quickPickHelper';

export interface FlowOptions {
  /** 是否在子菜单左上角显示返回按钮（从主菜单进入时为 true，独立命令调用时为 false） */
  allowBack?: boolean;
}

export type FlowOutcome = 'back' | 'done' | 'cancelled';

/**
 * 一站式快捷控制面板（QuickPick 主菜单，支持子菜单返回导航与实时刷新摘要）
 */
export async function openControlPanel(service: StyleService): Promise<void> {
  while (true) {
    const config = service.readConfig();
    const snapshot = service.inspectInjectionStatus(config);
    const items = buildMainMenuItems({
      config,
      snapshot,
      pendingReload: service.isPendingReload(),
    });

    const picked = await showSingleQuickPick(items, {
      title: formatTitle('快捷控制面板'),
      placeHolder: '选择操作、预设或要调节的样式参数…',
      showBackButton: false,
      matchOnDescription: true,
      matchOnDetail: true,
    });

    if (picked.kind !== 'selected' || !picked.item.actionId) {
      return;
    }

    const actionId = picked.item.actionId;
    let outcome: FlowOutcome = 'done';

    switch (actionId) {
      case 'toggleEnabled':
        await service.toggleEnabled();
        return;
      case 'reapply':
        await service.applyCurrentStyle({ reasonLabel: '手动重新应用' });
        return;
      case 'selectPreset':
        outcome = await selectPresetFlow(service, { allowBack: true });
        break;
      case 'toggleModules':
        outcome = await toggleModulesFlow(service, { allowBack: true });
        break;
      case 'exportProfile':
        outcome = await exportProfileFlow(service, { allowBack: true });
        break;
      case 'importProfile':
        outcome = await importProfileFlow(service, { allowBack: true });
        break;
      case 'adjustBlur':
        outcome = await adjustNumberSetting(service, {
          title: formatTitle('调节毛玻璃模糊度'),
          paramLabel: '毛玻璃模糊度',
          configKey: 'visual.blur',
          unit: 'px',
          min: 0,
          max: 40,
          current: config.visual.blur,
          presets: BLUR_PRESETS,
          allowBack: true,
        });
        break;
      case 'adjustOpacity':
        outcome = await adjustNumberSetting(service, {
          title: formatTitle('调节背景不透明度'),
          paramLabel: '背景不透明度',
          configKey: 'visual.opacity',
          unit: '',
          min: 0,
          max: 1,
          current: config.visual.opacity,
          presets: OPACITY_PRESETS,
          allowBack: true,
        });
        break;
      case 'adjustBorderRadius':
        outcome = await adjustNumberSetting(service, {
          title: formatTitle('调节浮层圆角半径'),
          paramLabel: '浮层圆角半径',
          configKey: 'visual.borderRadius',
          unit: 'px',
          min: 0,
          max: 28,
          current: config.visual.borderRadius,
          presets: BORDER_RADIUS_PRESETS,
          allowBack: true,
        });
        break;
      case 'adjustMotion':
        outcome = await adjustMotionFlow(service, { allowBack: true });
        break;
      case 'selectTabStyle':
        outcome = await selectTabStyleFlow(service, { allowBack: true });
        break;
      case 'selectCursorStyle':
        outcome = await selectCursorStyleFlow(service, { allowBack: true });
        break;
      case 'selectThemeMode':
        outcome = await selectThemeModeFlow(service, { allowBack: true });
        break;
      case 'moreAppearance':
        outcome = await moreAppearanceFlow(service, { allowBack: true });
        break;
      case 'openSettings':
        await service.openSettings();
        return;
      case 'resetConfig':
        await resetConfigFlow(service);
        return;
      case 'showDiagnostics':
        outcome = await showDiagnosticsFlow(service, { allowBack: true });
        break;
      case 'previewCss':
        await service.previewGeneratedCss();
        return;
    }

    if (outcome !== 'back') {
      return;
    }
  }
}

/**
 * 预设方案选择子菜单
 */
export async function selectPresetFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;
  const config = service.readConfig();
  const currentPreset = detectMatchingPreset(config);
  const items = buildPresetMenuItems(currentPreset?.id);

  const picked = await showSingleQuickPick(items, {
    title: formatTitle('切换预设方案'),
    placeHolder: '选择一套预设方案并立即应用（将批量写入对应参数并提示重载）',
    showBackButton: allowBack,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (picked.kind === 'back') {
    return 'back';
  }
  if (picked.kind !== 'selected' || !picked.item.preset) {
    return 'cancelled';
  }

  await service.updateSettingsBatch(
    { ...picked.item.preset.values },
    {
      applyAfter: true,
      reasonLabel: `已切换预设「${picked.item.preset.name}」`,
    },
  );
  return allowBack ? 'back' : 'done';
}

/**
 * 样式模块多选开关面板（canSelectMany: true）
 */
export async function toggleModulesFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;
  const config = service.readConfig();
  const items = buildModuleMenuItems(config);

  const selected = await showMultiQuickPick(items, {
    title: formatTitle('快速开关样式模块（多选）'),
    placeHolder: '勾选需要启用的 UI 区域模块，按 Enter 保存并应用',
    showBackButton: allowBack,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (selected.kind === 'back') {
    return 'back';
  }
  if (selected.kind !== 'selected') {
    return 'cancelled';
  }

  const selectedKeys = new Set(selected.items.map((item) => item.mod.key));
  const updates: Record<string, boolean> = {};
  for (const mod of MODULE_METADATA) {
    updates[mod.configKey] = selectedKeys.has(mod.key);
  }

  await service.updateSettingsBatch(updates, {
    applyAfter: true,
    reasonLabel: '已更新样式模块配置',
  });
  return allowBack ? 'back' : 'done';
}

/**
 * 导出标准 JSON 配置档案流程
 */
export async function exportProfileFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;
  const config = service.readConfig();
  let includeCustomCssPath = false;

  if (config.customCssPath.trim().length > 0) {
    const pathChoice = await showSingleQuickPick(
      buildExportPathChoiceItems(config.customCssPath),
      {
        title: formatTitle('导出配置档案选项'),
        placeHolder: '检测到已配置外部自定义 CSS 路径，是否写入导出档案？',
        showBackButton: allowBack,
      },
    );
    if (pathChoice.kind === 'back') {
      return 'back';
    }
    if (pathChoice.kind !== 'selected' || pathChoice.item.include === undefined) {
      return 'cancelled';
    }
    includeCustomCssPath = pathChoice.item.include;
  }

  const defaultUri = vscode.Uri.file(
    path.join(os.homedir(), 'teriri-style-profile.json'),
  );
  const targetUri = await vscode.window.showSaveDialog({
    defaultUri,
    filters: { 'Teriri 配置档案 (JSON)': ['json'] },
    saveLabel: '导出配置档案',
    title: formatTitle('导出配置档案 (JSON)'),
  });

  if (!targetUri) {
    return 'cancelled';
  }

  const serialized = serializeProfile(config, { includeCustomCssPath });
  await fs.promises.writeFile(targetUri.fsPath, serialized, 'utf8');
  void Promise.resolve(
    vscode.window.showInformationMessage(
      formatNotification(`已成功导出配置档案：${targetUri.fsPath}`),
    ),
  ).catch(() => {
    // 忽略信息通知自身异常
  });
  return 'done';
}

/**
 * 导入标准 JSON 配置档案流程：
 * 1. 预检档案是否包含非空外部自定义 CSS 路径，若包含则先通过对称选项询问是否一并导入（默认跳过）；
 * 2. 计算与本机当前配置的真实差异；若变更数为 0 则直接提示已一致并跳过写入；
 * 3. 写入前展示模态差异确认弹窗，确认后仅增量写入发生变更的配置项并汇报准确变更数。
 */
export async function importProfileFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;
  const selectedUris = await vscode.window.showOpenDialog({
    canSelectMany: false,
    canSelectFiles: true,
    canSelectFolders: false,
    filters: { 'Teriri 配置档案 (JSON)': ['json'] },
    openLabel: '导入配置档案',
    title: formatTitle('导入配置档案 (JSON)'),
  });

  if (!selectedUris || selectedUris.length === 0) {
    return 'cancelled';
  }

  const sourcePath = selectedUris[0].fsPath;
  const rawContent = await fs.promises.readFile(sourcePath, 'utf8');
  const inspection = inspectProfileJson(rawContent);
  let includeCustomCssPath = false;

  if (inspection.hasCustomCssPath && inspection.customCssPath) {
    const pathChoice = await showSingleQuickPick(
      buildImportPathChoiceItems(inspection.customCssPath),
      {
        title: formatTitle('导入配置档案选项'),
        placeHolder: '检测到档案包含外部自定义 CSS 路径，是否一并导入？',
        showBackButton: allowBack,
      },
    );
    if (pathChoice.kind === 'back') {
      return 'back';
    }
    if (pathChoice.kind !== 'selected' || pathChoice.item.include === undefined) {
      return 'cancelled';
    }
    includeCustomCssPath = pathChoice.item.include;
  }

  const parsed = parseProfileJson(rawContent, service.readConfig(), {
    includeCustomCssPath,
  });
  const confirmation = buildImportDiffConfirmation(parsed);

  if (confirmation.changedCount === 0) {
    const noChangeNotice = buildImportNoChangeNotice(parsed);
    const showNotice =
      noChangeNotice.level === 'warning'
        ? vscode.window.showWarningMessage
        : vscode.window.showInformationMessage;
    void Promise.resolve(
      showNotice(formatNotification(noChangeNotice.message)),
    ).catch(() => {
      // 忽略通知自身异常
    });
    return 'done';
  }

  const confirmBtn = BUTTON_LABELS.confirmImport;
  const choice = await vscode.window.showInformationMessage(
    formatNotification(confirmation.message),
    { modal: true, detail: confirmation.detail },
    confirmBtn,
  );
  if (choice !== confirmBtn) {
    return 'cancelled';
  }

  await service.updateSettingsBatch(parsed.settingsToApply, {
    applyAfter: true,
    reasonLabel: `已导入配置档案（共变更 ${confirmation.changedCount} 项配置）`,
  });

  if (confirmation.noticeSummary) {
    const showNotice =
      parsed.invalidKeys.length > 0
        ? vscode.window.showWarningMessage
        : vscode.window.showInformationMessage;
    void Promise.resolve(
      showNotice(formatNotification(`导入校验提示：${confirmation.noticeSummary}`)),
    ).catch(() => {
      // 忽略通知自身异常
    });
  }

  return 'done';
}

/**
 * 恢复默认配置确认流程
 */
export async function resetConfigFlow(service: StyleService): Promise<void> {
  const confirmBtn = BUTTON_LABELS.confirmReset;
  const choice = await vscode.window.showWarningMessage(
    formatNotification(
      '确定要将全部样式配置恢复为默认值并重新应用吗？自定义参数与自定义 CSS 将被重置。',
    ),
    { modal: true },
    confirmBtn,
  );
  if (choice !== confirmBtn) {
    return;
  }
  await service.resetAllSettings();
}

/**
 * 查看探测到的 workbench.html 路径与注入状态诊断面板（只读项与可执行操作分组清晰分离）
 */
export async function showDiagnosticsFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;

  while (true) {
    const config = service.readConfig();
    const snapshot = service.inspectInjectionStatus(config);
    const customCssSnapshot = service.inspectCustomCssStatus(config);
    const items = buildDiagnosticsMenuItems({
      config,
      snapshot,
      pendingReload: service.isPendingReload(),
      customCssSnapshot,
    });

    const picked = await showSingleQuickPick(items, {
      title: formatTitle('注入路径与状态诊断'),
      placeHolder: buildDiagnosticsPlaceholder(snapshot),
      showBackButton: allowBack,
      matchOnDescription: true,
      matchOnDetail: true,
    });

    if (picked.kind === 'back') {
      return 'back';
    }
    if (picked.kind !== 'selected') {
      return 'cancelled';
    }

    if (picked.item.readOnly || !picked.item.actionId) {
      // 点击只读状态项不静默关闭面板，保持诊断视图方便继续核对
      continue;
    }

    switch (picked.item.actionId) {
      case 'copyPath':
        if (snapshot.targetPath) {
          await vscode.env.clipboard.writeText(snapshot.targetPath);
          void Promise.resolve(
            vscode.window.showInformationMessage(
              formatNotification('已复制 workbench.html 路径到剪贴板。'),
            ),
          ).catch(() => {
            // 忽略信息通知自身异常
          });
        }
        continue;
      case 'previewCss':
        await service.previewGeneratedCss();
        return 'done';
      case 'openSettings':
        await service.openSettings();
        return 'done';
    }
  }
}

async function adjustNumberSetting(
  service: StyleService,
  opts: {
    title: string;
    paramLabel: string;
    configKey: string;
    unit: string;
    min: number;
    max: number;
    current: number;
    presets: readonly NumberPresetOption[];
    allowBack: boolean;
  },
): Promise<FlowOutcome> {
  let current = opts.current;

  while (true) {
    const items = buildNumberMenuItems({
      unit: opts.unit,
      min: opts.min,
      max: opts.max,
      current,
      presets: opts.presets,
    });

    const picked = await showSingleQuickPick(items, {
      title: opts.title,
      placeHolder: `选择推荐档位或输入自定义数值（${opts.min}–${formatNumberUnit(opts.max, opts.unit)}）`,
      showBackButton: opts.allowBack,
    });

    if (picked.kind === 'back') {
      return 'back';
    }
    if (picked.kind !== 'selected') {
      return 'cancelled';
    }

    let nextValue: number;
    if (picked.item.isCustom) {
      const inputResult = await showValidatedInputBox({
        title: opts.title,
        prompt: `请输入 ${opts.min} 到 ${opts.max} 之间的${opts.paramLabel}数值`,
        value: String(current),
        showBackButton: true,
        validateInput: (text) => validateNumberInput(text, opts.min, opts.max),
      });
      if (inputResult.kind === 'back') {
        continue;
      }
      if (inputResult.kind !== 'accepted') {
        return 'cancelled';
      }
      const parsed = parseValidatedNumberInput(
        inputResult.value,
        opts.min,
        opts.max,
      );
      if (parsed === undefined) {
        continue;
      }
      nextValue = parsed;
    } else if (picked.item.value !== undefined) {
      nextValue = picked.item.value;
    } else {
      continue;
    }

    current = nextValue;
    await service.updateSettingsBatch(
      { [opts.configKey]: nextValue },
      {
        applyAfter: true,
        reasonLabel: `已更新${opts.paramLabel}为 ${formatNumberUnit(nextValue, opts.unit)}`,
      },
    );
    return opts.allowBack ? 'back' : 'done';
  }
}

async function adjustMotionFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;

  while (true) {
    const config = service.readConfig();
    const items = buildMotionMenuItems(config);

    const picked = await showSingleQuickPick(items, {
      title: formatTitle('动效开关与时长倍率'),
      placeHolder: '选择启用/禁用动效，或调整动画时长倍率',
      showBackButton: allowBack,
      matchOnDescription: true,
      matchOnDetail: true,
    });

    if (picked.kind === 'back') {
      return 'back';
    }
    if (picked.kind !== 'selected' || !picked.item.action) {
      return 'cancelled';
    }

    const action = picked.item.action;
    if (action.type === 'toggleEnabled') {
      const nextEnabled = !config.motion.enabled;
      await service.updateSettingsBatch(
        { 'motion.enabled': nextEnabled },
        {
          applyAfter: true,
          reasonLabel: nextEnabled ? '已启用全局动效' : '已禁用全局动效',
        },
      );
      if (!allowBack) {
        return 'done';
      }
      continue;
    }

    if (action.type === 'setScale') {
      await service.updateSettingsBatch(
        { 'motion.enabled': true, 'motion.durationScale': action.scale },
        {
          applyAfter: true,
          reasonLabel: `已设置动效倍率为 ${formatNumberUnit(action.scale, 'x')}`,
        },
      );
      if (!allowBack) {
        return 'done';
      }
      continue;
    }

    const inputResult = await showValidatedInputBox({
      title: formatTitle('自定义动效时长倍率'),
      prompt: '请输入 0.2 到 3 之间的倍率（小于 1 更快，大于 1 更慢）',
      value: String(config.motion.durationScale),
      showBackButton: true,
      validateInput: (text) => validateNumberInput(text, 0.2, 3),
    });

    if (inputResult.kind === 'back') {
      continue;
    }
    if (inputResult.kind !== 'accepted') {
      return 'cancelled';
    }
    const val = parseValidatedNumberInput(inputResult.value, 0.2, 3);
    if (val === undefined) {
      continue;
    }

    await service.updateSettingsBatch(
      { 'motion.enabled': true, 'motion.durationScale': val },
      {
        applyAfter: true,
        reasonLabel: `已设置动效倍率为 ${formatNumberUnit(val, 'x')}`,
      },
    );
    if (!allowBack) {
      return 'done';
    }
  }
}

async function selectTabStyleFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;
  const current = service.readConfig().motion.tabStyle;
  const items = buildEnumMenuItems<TabAnimationStyle>(
    '新建标签页入场动画',
    TAB_STYLE_OPTIONS,
    current,
    '当前风格',
  );

  const picked = await showSingleQuickPick(items, {
    title: formatTitle('切换标签页动效风格'),
    placeHolder: '选择新建标签页时的动画风格',
    showBackButton: allowBack,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (picked.kind === 'back') {
    return 'back';
  }
  if (picked.kind !== 'selected' || !picked.item.value) {
    return 'cancelled';
  }

  await service.updateSettingsBatch(
    { 'motion.tabStyle': picked.item.value },
    {
      applyAfter: true,
      reasonLabel: `已切换标签页动效为 ${getEnumOptionLabel(TAB_STYLE_OPTIONS, picked.item.value)}`,
    },
  );
  return allowBack ? 'back' : 'done';
}

async function editCursorColorPrompt(
  service: StyleService,
  currentColor: string,
): Promise<'accepted' | 'back' | 'cancelled'> {
  const inputResult = await showValidatedInputBox({
    title: formatTitle('设置单色光标颜色'),
    prompt: '请输入合法的 CSS 颜色值（例如 #00e5ff、rgb(0, 229, 255) 或 cyan）',
    value: currentColor,
    placeHolder: '#00e5ff',
    showBackButton: true,
    validateInput: (text) => validateCssColorInput(text),
  });

  if (inputResult.kind === 'back') {
    return 'back';
  }
  if (inputResult.kind !== 'accepted') {
    return 'cancelled';
  }
  const color = parseValidatedCssColorInput(inputResult.value);
  if (!color) {
    return 'back';
  }

  await service.updateSettingsBatch(
    { 'cursor.color': color },
    {
      applyAfter: true,
      reasonLabel: `已更新单色光标颜色为 ${color}`,
    },
  );
  return 'accepted';
}

async function selectCursorStyleFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;

  while (true) {
    const config = service.readConfig();
    const items = buildCursorMenuItems(config);

    const picked = await showSingleQuickPick(items, {
      title: formatTitle('光标风格、颜色与宽度'),
      placeHolder: '选择光标风格，或调节单色颜色、宽度（1–8px）与光晕开关',
      showBackButton: allowBack,
      matchOnDescription: true,
      matchOnDetail: true,
    });

    if (picked.kind === 'back') {
      return 'back';
    }
    if (picked.kind !== 'selected' || !picked.item.action) {
      return 'cancelled';
    }

    const action = picked.item.action;
    if (action.type === 'editColor') {
      const colorOutcome = await editCursorColorPrompt(
        service,
        config.cursor.color,
      );
      if (colorOutcome === 'cancelled') {
        return 'cancelled';
      }
      continue;
    }

    if (action.type === 'adjustWidth') {
      const widthOutcome = await adjustNumberSetting(service, {
        title: formatTitle('调节光标宽度'),
        paramLabel: '光标宽度',
        configKey: 'cursor.width',
        unit: 'px',
        min: 1,
        max: 8,
        current: config.cursor.width,
        presets: CURSOR_WIDTH_PRESETS,
        allowBack: true,
      });
      if (widthOutcome === 'cancelled') {
        return 'cancelled';
      }
      continue;
    }

    if (action.type === 'toggleGlow') {
      const nextGlow = !config.cursor.glow;
      await service.updateSettingsBatch(
        { 'cursor.glow': nextGlow },
        {
          applyAfter: true,
          reasonLabel: nextGlow ? '已启用光标光晕效果' : '已禁用光标光晕效果',
        },
      );
      if (!allowBack) {
        return 'done';
      }
      continue;
    }

    const previousStyle = config.cursor.style;
    await service.updateSettingsBatch(
      { 'cursor.style': action.style },
      {
        applyAfter: true,
        reasonLabel: `已切换光标风格为 ${getEnumOptionLabel(CURSOR_STYLE_OPTIONS, action.style)}`,
      },
    );

    // 当用户从其他风格新切换为 solid 时，直接引导设置单色光标颜色（可点击返回跳过）
    if (action.style === 'solid' && previousStyle !== 'solid') {
      const colorOutcome = await editCursorColorPrompt(
        service,
        config.cursor.color,
      );
      if (colorOutcome === 'cancelled') {
        return 'cancelled';
      }
    }

    if (!allowBack) {
      return 'done';
    }
  }
}

async function selectThemeModeFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;
  const current = service.readConfig().theme.mode;
  const items = buildEnumMenuItems<ThemeMode>(
    '深浅色主题适配模式',
    THEME_MODE_OPTIONS,
    current,
    '当前模式',
  );

  const picked = await showSingleQuickPick(items, {
    title: formatTitle('切换主题适配模式'),
    placeHolder: '选择毛玻璃与阴影的深浅色适配模式',
    showBackButton: allowBack,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (picked.kind === 'back') {
    return 'back';
  }
  if (picked.kind !== 'selected' || !picked.item.value) {
    return 'cancelled';
  }

  await service.updateSettingsBatch(
    { 'theme.mode': picked.item.value },
    {
      applyAfter: true,
      reasonLabel: `已切换主题适配模式为 ${getEnumOptionLabel(THEME_MODE_OPTIONS, picked.item.value)}`,
    },
  );
  return allowBack ? 'back' : 'done';
}

async function selectMotionEasingFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;
  const current = service.readConfig().motion.easing;
  const items = buildEnumMenuItems<MotionEasing>(
    '动效缓动曲线预设',
    MOTION_EASING_OPTIONS,
    current,
    '当前曲线',
  );

  const picked = await showSingleQuickPick(items, {
    title: formatTitle('切换动效缓动曲线'),
    placeHolder: '选择应用于窗口过渡、浮层入场与控件交互的缓动曲线',
    showBackButton: allowBack,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (picked.kind === 'back') {
    return 'back';
  }
  if (picked.kind !== 'selected' || !picked.item.value) {
    return 'cancelled';
  }

  await service.updateSettingsBatch(
    { 'motion.easing': picked.item.value },
    {
      applyAfter: true,
      reasonLabel: `已切换动效缓动曲线为 ${getEnumOptionLabel(MOTION_EASING_OPTIONS, picked.item.value)}`,
    },
  );
  return allowBack ? 'back' : 'done';
}

async function moreAppearanceFlow(
  service: StyleService,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const allowBack = options.allowBack ?? false;

  while (true) {
    const config = service.readConfig();
    const items = buildMoreAppearanceMenuItems(config);

    const picked = await showSingleQuickPick(items, {
      title: formatTitle('更多视觉与动效参数'),
      placeHolder: '调节背景亮度、饱和度、动效缓动曲线或侧边栏 Emoji 指示图标',
      showBackButton: allowBack,
      matchOnDescription: true,
      matchOnDetail: true,
    });

    if (picked.kind === 'back') {
      return 'back';
    }
    if (picked.kind !== 'selected' || !picked.item.actionId) {
      return 'cancelled';
    }

    let subOutcome: FlowOutcome = 'back';
    switch (picked.item.actionId) {
      case 'adjustBrightness':
        subOutcome = await adjustNumberSetting(service, {
          title: formatTitle('调节毛玻璃背景亮度'),
          paramLabel: '毛玻璃背景亮度',
          configKey: 'visual.brightness',
          unit: '%',
          min: 50,
          max: 200,
          current: config.visual.brightness,
          presets: BRIGHTNESS_PRESETS,
          allowBack: true,
        });
        break;
      case 'adjustSaturate':
        subOutcome = await adjustNumberSetting(service, {
          title: formatTitle('调节毛玻璃背景饱和度'),
          paramLabel: '毛玻璃背景饱和度',
          configKey: 'visual.saturate',
          unit: '%',
          min: 50,
          max: 250,
          current: config.visual.saturate,
          presets: SATURATE_PRESETS,
          allowBack: true,
        });
        break;
      case 'selectEasing':
        subOutcome = await selectMotionEasingFlow(service, { allowBack: true });
        break;
      case 'toggleEmojiIndicator': {
        const nextVal = !config.sidebar.showEmojiIndicator;
        await service.updateSettingsBatch(
          { 'sidebar.showEmojiIndicator': nextVal },
          {
            applyAfter: true,
            reasonLabel: nextVal
              ? '已启用侧边栏 Emoji 指示图标'
              : '已禁用侧边栏 Emoji 指示图标',
          },
        );
        subOutcome = 'back';
        break;
      }
    }

    if (subOutcome === 'cancelled') {
      return 'cancelled';
    }
  }
}
