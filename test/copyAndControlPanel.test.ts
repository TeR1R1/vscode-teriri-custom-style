import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { COMMAND_IDS } from '../src/constants';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { createMapConfigReader, parseConfig } from '../src/config/parser';
import {
  applyPresetToConfig,
  countEnabledModules,
  MODULE_METADATA,
  STYLE_PRESETS,
} from '../src/config/presets';
import { parseProfileJson } from '../src/config/profile';
import { buildCustomCssTemplate } from '../src/styles/customCssTemplate';
import { buildPreviewCssDocument, generateCss } from '../src/styles/generator';
import {
  BLUR_PRESETS,
  buildCursorMenuItems,
  buildCustomCssMenuItems,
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
  buildPresetPlaceholder,
  CONTROL_PANEL_ACTION_OPERATION_NAMES,
  CURSOR_WIDTH_PRESETS,
  getControlPanelActionOperationName,
  LIST_ROW_BORDER_RADIUS_PRESETS,
  MainMenuActionId,
} from '../src/ui/controlPanelModel';
import {
  BRAND_PREFIX,
  BUTTON_LABELS,
  COMMAND_OPERATION_NAMES,
  formatApplySummary,
  formatErrorNotification,
  formatModuleCount,
  formatNotification,
  formatNumberUnit,
  formatStatusBarText,
  formatTitle,
  formatToggleStatus,
  HOVER_WIDGET_TERM,
  MOTION_EASING_OPTIONS,
  TAB_STYLE_OPTIONS,
  THEME_MODE_OPTIONS,
} from '../src/ui/copy';
import {
  MinimalDisposable,
  MinimalInputBox,
  MinimalQuickInputButton,
  MinimalQuickPick,
  MinimalQuickPickItem,
  QUICK_PICK_SEPARATOR_KIND,
  runMultiQuickPick,
  runSingleQuickPick,
  runValidatedInputBox,
} from '../src/ui/quickPickController';

const REPO_ROOT = path.resolve(__dirname, '../..');

function createFakeQuickPick<T extends MinimalQuickPickItem>(): {
  qp: MinimalQuickPick<T>;
  triggerAccept: () => void;
  triggerButton: (button: MinimalQuickInputButton) => void;
  triggerHide: () => void;
  getDisposed: () => boolean;
} {
  let acceptHandler: (() => void) | undefined;
  let buttonHandler: ((btn: MinimalQuickInputButton) => void) | undefined;
  let hideHandler: (() => void) | undefined;
  let disposed = false;

  const makeDisposable = (onDispose: () => void): MinimalDisposable => ({
    dispose: onDispose,
  });

  const qp: MinimalQuickPick<T> = {
    title: undefined,
    placeholder: undefined,
    items: [],
    activeItems: [],
    selectedItems: [],
    canSelectMany: false,
    matchOnDescription: false,
    matchOnDetail: false,
    buttons: [],
    show: () => undefined,
    hide: () => {
      hideHandler?.();
    },
    dispose: () => {
      disposed = true;
    },
    onDidAccept: (listener) => {
      acceptHandler = listener;
      return makeDisposable(() => {
        acceptHandler = undefined;
      });
    },
    onDidTriggerButton: (listener) => {
      buttonHandler = listener;
      return makeDisposable(() => {
        buttonHandler = undefined;
      });
    },
    onDidHide: (listener) => {
      hideHandler = listener;
      return makeDisposable(() => {
        hideHandler = undefined;
      });
    },
  };

  return {
    qp,
    triggerAccept: () => acceptHandler?.(),
    triggerButton: (button) => buttonHandler?.(button),
    triggerHide: () => hideHandler?.(),
    getDisposed: () => disposed,
  };
}

function createFakeInputBox(): {
  ib: MinimalInputBox;
  setValue: (val: string) => void;
  triggerAccept: () => void;
  triggerButton: (button: MinimalQuickInputButton) => void;
  triggerHide: () => void;
  getDisposed: () => boolean;
} {
  let changeHandler: ((val: string) => void) | undefined;
  let acceptHandler: (() => void) | undefined;
  let buttonHandler: ((btn: MinimalQuickInputButton) => void) | undefined;
  let hideHandler: (() => void) | undefined;
  let disposed = false;

  const makeDisposable = (onDispose: () => void): MinimalDisposable => ({
    dispose: onDispose,
  });

  const ib: MinimalInputBox = {
    title: undefined,
    prompt: undefined,
    value: '',
    placeholder: undefined,
    validationMessage: undefined,
    buttons: [],
    show: () => undefined,
    hide: () => {
      hideHandler?.();
    },
    dispose: () => {
      disposed = true;
    },
    onDidChangeValue: (listener) => {
      changeHandler = listener;
      return makeDisposable(() => {
        changeHandler = undefined;
      });
    },
    onDidAccept: (listener) => {
      acceptHandler = listener;
      return makeDisposable(() => {
        acceptHandler = undefined;
      });
    },
    onDidTriggerButton: (listener) => {
      buttonHandler = listener;
      return makeDisposable(() => {
        buttonHandler = undefined;
      });
    },
    onDidHide: (listener) => {
      hideHandler = listener;
      return makeDisposable(() => {
        hideHandler = undefined;
      });
    },
  };

  return {
    ib,
    setValue: (val) => {
      ib.value = val;
      changeHandler?.(val);
    },
    triggerAccept: () => acceptHandler?.(),
    triggerButton: (button) => buttonHandler?.(button),
    triggerHide: () => hideHandler?.(),
    getDisposed: () => disposed,
  };
}

describe('集中式文案与模块计数契约（ui/copy & styles/generator）', () => {
  it('generateCss 在全开 15 模块并同时启用光标、排版与内外自定义 CSS 时，enabledModules 严格不超过 15 且不混入附加分段', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-contract-'));
    const externalCss = path.join(tmpDir, 'ext.css');
    fs.writeFileSync(externalCss, '.ext-rule { opacity: 0.95; }', 'utf8');

    try {
      const fullConfig = parseConfig(
        createMapConfigReader({
          'modules.windowTransition': true,
          'cursor.style': 'rainbow',
          'typography.uiFontFamily': '"HarmonyOS Sans SC", sans-serif',
          customCss: '.inline-rule { color: cyan; }',
          customCssPath: externalCss,
        }),
      );
      const generated = generateCss(fullConfig);
      const validModuleKeys = new Set(MODULE_METADATA.map((item) => item.key));

      assert.equal(generated.enabledModules.length, 15);
      for (const mod of generated.enabledModules) {
        assert.ok(
          validModuleKeys.has(mod),
          `enabledModules 不应包含非 UI 区域模块：${mod}`,
        );
      }
      assert.deepEqual(generated.extraSections, [
        'cursor',
        'typography',
        'customCssFile',
        'customCssInline',
      ]);

      const preview = buildPreviewCssDocument(fullConfig, {
        detectedColorTheme: 'dark',
      });
      assert.match(preview.content, /已启用模块（15\/15）：/);
      assert.match(
        preview.content,
        /附加样式分段（4）：光标样式、字体与排版、外部自定义 CSS 文件、内联自定义 CSS 片段/,
      );

      const summary = formatApplySummary({
        action: 'updated',
        enabledModuleCount: generated.enabledModules.length,
        totalModuleCount: MODULE_METADATA.length,
        reasonLabel: '已更新样式模块配置',
      });
      assert.equal(
        summary,
        'Teriri 样式：已更新样式模块配置，已成功更新样式注入（已启用 15/15 个模块）。',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('文案格式化助手应统一品牌前缀、状态词与无空格数值/计数格式且避免重复前缀', () => {
    assert.equal(formatTitle('快捷控制面板'), 'Teriri 样式：快捷控制面板');
    assert.equal(
      formatStatusBarText('$(error)', '路径异常'),
      '$(error) Teriri 样式 · 路径异常',
    );
    assert.equal(
      formatNotification('已复制路径。'),
      `${BRAND_PREFIX}已复制路径。`,
    );
    assert.equal(
      formatNotification(`${BRAND_PREFIX}已复制路径。`),
      `${BRAND_PREFIX}已复制路径。`,
    );
    assert.equal(
      formatErrorNotification('启用', '权限不足'),
      'Teriri 样式：启用失败：权限不足',
    );
    assert.equal(formatToggleStatus(true), '已启用');
    assert.equal(formatToggleStatus(false), '已禁用');
    assert.equal(formatModuleCount(14, 15), '14/15');
    assert.equal(formatNumberUnit(12, 'px'), '12px');
    assert.equal(formatNumberUnit(0.5, 'x'), '0.5x');
    assert.equal(formatNumberUnit(120, '%'), '120%');
    assert.equal(BUTTON_LABELS.openSettings, '打开扩展设置');
    assert.equal(HOVER_WIDGET_TERM, '悬停提示框');
  });

  it('内置预设详情、package.json 与 README 应消除事实漂移且统一悬停组件术语', () => {
    // 1. 核对 5 套预设的 detail 均准确标注启用模块数（如 14/15、9/15、12/15、15/15）
    for (const preset of STYLE_PRESETS) {
      const applied = applyPresetToConfig(DEFAULT_CONFIG, preset);
      const countText = formatModuleCount(
        countEnabledModules(applied.modules),
        MODULE_METADATA.length,
      );
      assert.ok(
        preset.detail.includes(countText),
        `预设「${preset.name}」的 detail 应包含实际模块计数 ${countText}，当前为：${preset.detail}`,
      );
    }

    // 2. 核对 package.json 与 README 不再残留旧品牌混用、历史内部模块名或不一致悬停术语
    const pkgRaw = fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8');
    const readmeRaw = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');

    assert.doesNotMatch(pkgRaw, /Teriri 自定义样式/);
    assert.doesNotMatch(pkgRaw, /原 Scrolling|原 Misc|悬停文档窗口|悬停提示气泡|悬停浮层/);
    assert.match(pkgRaw, /Windsurf/);
    assert.match(pkgRaw, /600ms/);

    assert.doesNotMatch(readmeRaw, /Teriri 自定义样式/);
    assert.doesNotMatch(readmeRaw, /悬停提示窗|鼠标悬停提示窗口|悬停文档浮层|悬停提示气泡|悬停浮层/);
    assert.doesNotMatch(
      readmeRaw,
      /`[^`]+`\s+(?:px|%|ms)\b/,
      'README.md 参数表单位应统一写入反引号内且不带多余空格（如 `0–40px`）',
    );
    assert.match(readmeRaw, /路径异常/);
    assert.match(readmeRaw, /不支持 Web 宿主/);
    assert.match(readmeRaw, /extensionKind/);
    assert.match(readmeRaw, /v2 多编辑器/);
    assert.match(readmeRaw, /Teriri 样式 · 未注入/);

    // 3. 核对 MODULE_METADATA 中悬停提示框归属唯一且 README 预设表与实际模块计数一致
    const menusMeta = MODULE_METADATA.find((item) => item.key === 'menus');
    const commandPaletteMeta = MODULE_METADATA.find(
      (item) => item.key === 'commandPalette',
    );
    assert.ok(menusMeta && commandPaletteMeta);
    assert.doesNotMatch(menusMeta.label, /悬停提示框/);
    assert.doesNotMatch(menusMeta.description, /悬停提示框/);
    assert.match(commandPaletteMeta.description, /悬停提示框/);

    for (const preset of STYLE_PRESETS) {
      const applied = applyPresetToConfig(DEFAULT_CONFIG, preset);
      const countText = formatModuleCount(
        countEnabledModules(applied.modules),
        MODULE_METADATA.length,
      );
      const presetRowPattern = new RegExp(
        `\\*\\*${preset.name}\\*\\*[^\\n]*${countText.replace('/', '\\/')}`,
      );
      assert.match(
        readmeRaw,
        presetRowPattern,
        `README.md 预设表「${preset.name}」行应准确标注模块计数 ${countText}`,
      );
    }
  });
});

describe('控制面板纯构造器与 QuickPick 导航（ui/controlPanelModel & ui/quickPickController）', () => {
  const resolvedSnapshot = {
    resolved: true,
    targetPath: '/app/workbench.esm.html',
    source: 'appRoot' as const,
    isPatched: true,
    hasBackup: true,
  };

  it('主菜单应包含 4 个分组、补齐更多视觉与动效参数入口、移出低频 Emoji 开关且不泄露内部配置键', () => {
    const items = buildMainMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: resolvedSnapshot,
      pendingReload: false,
    });

    const separators = items.filter((i) => i.kind === QUICK_PICK_SEPARATOR_KIND);
    assert.equal(separators.length, 4);

    const actionIds = items.map((i) => i.actionId).filter(Boolean);
    assert.ok(actionIds.includes('moreAppearance'));
    assert.ok(actionIds.includes('selectCursorStyle'));

    // 低频 Emoji 指示器不再占据顶层主菜单
    assert.equal(
      items.some((i) => i.label.includes('Emoji')),
      false,
    );

    // 统一按钮名称、无空格单位且无裸露内部配置键
    const openSettingsItem = items.find((i) => i.actionId === 'openSettings');
    assert.equal(openSettingsItem?.label, '$(gear) 打开扩展设置');

    for (const item of items) {
      const combined = `${item.label} ${item.description ?? ''} ${item.detail ?? ''}`;
      assert.doesNotMatch(
        combined,
        /\b(?:visual|motion|modules|cursor|sidebar|typography)\.[a-zA-Z]+\b/,
        `主菜单不应暴露内部配置键：${combined}`,
      );
      assert.doesNotMatch(combined, /\d+ px\b/, `主菜单单位不应带空格：${combined}`);
    }
  });

  it('全部子菜单应具备清晰分组分隔、统一图标列左对齐、完整中文说明且不暴露内部键名', () => {
    // 1. 预设子菜单
    const presetItems = buildPresetMenuItems('balanced');
    assert.ok(presetItems.some((i) => i.kind === QUICK_PICK_SEPARATOR_KIND));
    for (const item of presetItems.filter((i) => i.kind !== QUICK_PICK_SEPARATOR_KIND)) {
      assert.match(item.label, /^\$\((?:check|sparkle)\) /);
    }

    // 2. 模块多选列表（不暴露 modules.xxx，覆盖全部 15 个模块）
    const moduleItems = buildModuleMenuItems(DEFAULT_CONFIG);
    assert.equal(moduleItems.length, 15);
    assert.ok(moduleItems.some((item) => item.mod.key === 'titleBar'));
    for (const item of moduleItems) {
      assert.ok(item.description === '已启用' || item.description === '已禁用');
      assert.doesNotMatch(item.description ?? '', /modules\./);
    }

    // 3. 数值调节子菜单（推荐档位与自定义间有分隔符，所有项左对齐）
    const numberItems = buildNumberMenuItems({
      unit: 'px',
      min: 0,
      max: 40,
      current: 12,
      presets: BLUR_PRESETS,
    });
    assert.equal(
      numberItems.filter((i) => i.kind === QUICK_PICK_SEPARATOR_KIND).length,
      2,
    );
    for (const item of numberItems.filter((i) => i.kind !== QUICK_PICK_SEPARATOR_KIND)) {
      assert.match(item.label, /^\$\((?:check|circle-outline|edit)\) /);
    }

    // 4. 动效子菜单（3 个分组，当前项 $(check)，0.75x 有中文说明）
    const motionItems = buildMotionMenuItems(DEFAULT_CONFIG);
    assert.equal(
      motionItems.filter((i) => i.kind === QUICK_PICK_SEPARATOR_KIND).length,
      3,
    );
    const speed075 = motionItems.find((i) => i.label.includes('0.75x'));
    assert.ok(speed075 && typeof speed075.description === 'string' && speed075.description.length > 0);
    const speed100 = motionItems.find((i) => i.label.includes('1.0x'));
    assert.ok(speed100?.label.startsWith('$(check) '));

    // 5. 枚举子菜单（tabStyle / themeMode / motionEasing 均带 detail 与统一图标）
    for (const items of [
      buildEnumMenuItems('标签页', TAB_STYLE_OPTIONS, 'flip', '当前风格'),
      buildEnumMenuItems('主题', THEME_MODE_OPTIONS, 'auto', '当前模式'),
      buildEnumMenuItems('缓动', MOTION_EASING_OPTIONS, 'smooth', '当前曲线'),
    ]) {
      const selectable = items.filter((i) => i.kind !== QUICK_PICK_SEPARATOR_KIND);
      for (const item of selectable) {
        assert.match(item.label, /^\$\((?:check|circle-outline)\) /);
        assert.ok(typeof item.detail === 'string' && item.detail.length > 0);
      }
    }

    // 6. 光标子菜单（包含风格选择、单色光标颜色、宽度 1–8px 与光晕开关四类入口）
    const cursorItems = buildCursorMenuItems(DEFAULT_CONFIG);
    assert.equal(
      cursorItems.filter((i) => i.kind === QUICK_PICK_SEPARATOR_KIND).length,
      2,
    );
    const editColorItem = cursorItems.find((i) => i.action?.type === 'editColor');
    assert.ok(editColorItem);
    assert.match(editColorItem.description ?? '', /#00e5ff/);

    const adjustWidthItem = cursorItems.find((i) => i.action?.type === 'adjustWidth');
    assert.ok(adjustWidthItem);
    assert.match(adjustWidthItem.description ?? '', /2px/);

    const toggleGlowItem = cursorItems.find((i) => i.action?.type === 'toggleGlow');
    assert.ok(toggleGlowItem);
    assert.match(toggleGlowItem.label, /启用光标光晕效果/);
    assert.match(toggleGlowItem.description ?? '', /已禁用/);

    // 光晕开启且宽度变更时，光标子菜单与主菜单摘要同步更新
    const glowCursorConfig = parseConfig(
      createMapConfigReader({
        'cursor.style': 'rainbow',
        'cursor.width': 4,
        'cursor.glow': true,
      }),
    );
    const glowCursorItems = buildCursorMenuItems(glowCursorConfig);
    const glowWidthItem = glowCursorItems.find((i) => i.action?.type === 'adjustWidth');
    const glowToggleItem = glowCursorItems.find((i) => i.action?.type === 'toggleGlow');
    assert.match(glowWidthItem?.description ?? '', /4px/);
    assert.match(glowToggleItem?.label ?? '', /关闭光标光晕效果/);
    assert.match(glowToggleItem?.description ?? '', /已启用/);

    const glowMainItems = buildMainMenuItems({
      config: glowCursorConfig,
      snapshot: resolvedSnapshot,
      pendingReload: false,
    });
    const mainCursorItem = glowMainItems.find((i) => i.actionId === 'selectCursorStyle');
    assert.match(mainCursorItem?.description ?? '', /4px/);
    assert.match(mainCursorItem?.description ?? '', /光晕已启用/);

    assert.ok(CURSOR_WIDTH_PRESETS.length >= 4);
    assert.equal(CURSOR_WIDTH_PRESETS[0].value, 1);
    assert.equal(CURSOR_WIDTH_PRESETS[CURSOR_WIDTH_PRESETS.length - 1].value, 8);

    // 7. 更多视觉与动效参数子菜单（覆盖列表行圆角、亮度、饱和度、缓动曲线、Emoji 开关与 3 项排版入口，且不暴露内部键名）
    const moreItems = buildMoreAppearanceMenuItems(DEFAULT_CONFIG);
    const moreActions = moreItems.map((i) => i.actionId).filter(Boolean);
    assert.deepEqual(moreActions, [
      'adjustListRowBorderRadius',
      'adjustBrightness',
      'adjustSaturate',
      'selectEasing',
      'toggleEmojiIndicator',
      'editUiFontFamily',
      'editHoverFontFamily',
      'editKeywordHighlightSelector',
    ]);
    for (const item of moreItems) {
      const combined = `${item.label} ${item.description ?? ''} ${item.detail ?? ''}`;
      assert.doesNotMatch(
        combined,
        /\b(?:visual|motion|modules|cursor|sidebar|typography)\.[a-zA-Z]+\b/,
        `更多视觉与动效参数子菜单不应暴露内部配置键：${combined}`,
      );
    }
    assert.equal(LIST_ROW_BORDER_RADIUS_PRESETS[0].value, 0);
    assert.equal(
      LIST_ROW_BORDER_RADIUS_PRESETS[LIST_ROW_BORDER_RADIUS_PRESETS.length - 1]
        .value,
      16,
    );

    // 8. 诊断子菜单（只读与操作两组分离，全局开关与模块计数独立成项，包含外部 CSS 管理入口）
    const diagItems = buildDiagnosticsMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: resolvedSnapshot,
      pendingReload: false,
    });
    assert.equal(
      diagItems.filter((i) => i.kind === QUICK_PICK_SEPARATOR_KIND).length,
      2,
    );
    const backupItem = diagItems.find((i) => i.label.includes('纯净备份文件'));
    assert.ok(backupItem);
    assert.doesNotMatch(backupItem.description ?? '', /全局开关|模块/);
    const globalItem = diagItems.find((i) => i.label.includes('全局开关'));
    assert.ok(globalItem?.readOnly === true);
    assert.match(globalItem.description ?? '', /14\/15/);
    const copyPathItem = diagItems.find((i) => i.actionId === 'copyPath');
    assert.ok(copyPathItem && copyPathItem.readOnly !== true);
    const manageCustomCssDiagItem = diagItems.find(
      (i) => i.actionId === 'manageCustomCss',
    );
    assert.ok(manageCustomCssDiagItem);

    // 9. 导出与导入路径选项对称且不暴露 customCssPath 键名
    const exportItems = buildExportPathChoiceItems('/tmp/custom.css');
    for (const item of exportItems) {
      assert.doesNotMatch(item.label, /customCssPath/);
    }
    const importItems = buildImportPathChoiceItems('/tmp/custom.css');
    const importSelectable = importItems.filter(
      (i) => i.kind !== QUICK_PICK_SEPARATOR_KIND,
    );
    assert.equal(importSelectable.length, 2);
    assert.equal(importSelectable[0].include, false);
    assert.equal(importSelectable[1].include, true);
    assert.equal(importSelectable[1].description, '/tmp/custom.css');
    for (const item of importItems) {
      assert.doesNotMatch(item.label, /customCssPath/);
    }
  });

  it('导入差异确认摘要与诊断面板外部 CSS 可观测性应准确展示变更、真实目标与监听健康态且不暴露内部键名', () => {
    const parsed = parseProfileJson(
      JSON.stringify({
        schemaVersion: 1,
        settings: {
          'visual.blur': 20,
          'visual.opacity': DEFAULT_CONFIG.visual.opacity,
          customCss: '.custom { opacity: 0.9; }',
          customCssPath: '/tmp/my-style.css',
          'motion.easing': 'invalid-easing',
          workbenchHtmlPath: '/blocked/workbench.html',
        },
      }),
      DEFAULT_CONFIG,
      { includeCustomCssPath: true },
    );

    const confirmation = buildImportDiffConfirmation(parsed);
    assert.equal(confirmation.changedCount, 3);
    assert.equal(confirmation.affectsInlineCustomCss, true);
    assert.equal(confirmation.affectsCustomCssPath, true);
    assert.match(confirmation.message, /3 项实际变更/);
    assert.match(confirmation.detail, /实际变更项数：3 项/);
    assert.match(confirmation.detail, /内联自定义 CSS 片段：是/);
    assert.match(confirmation.detail, /外部自定义 CSS 路径：是（\/tmp\/my-style\.css）/);
    assert.ok(confirmation.noticeSummary);
    assert.match(confirmation.noticeSummary, /已自动跳过 1 项/);
    assert.match(confirmation.noticeSummary, /已拦截 1 项/);
    assert.doesNotMatch(
      `${confirmation.message} ${confirmation.detail}`,
      /\b(?:visual\.blur|motion\.easing|customCssPath|workbenchHtmlPath)\b/,
    );

    // 诊断面板：已配置符号链接且监听正常时展示解析路径、真实目标与监听中状态
    const watchingDiag = buildDiagnosticsMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: resolvedSnapshot,
      pendingReload: false,
      customCssSnapshot: {
        configured: true,
        configuredPath: '~/dotfiles/link.css',
        resolvedPath: '/home/user/dotfiles/link.css',
        realTargetPath: '/home/user/repo/real.css',
        pathValid: true,
        readable: true,
        watcherStatus: 'watching',
        retryCount: 0,
      },
    });
    const cssStatusItem = watchingDiag.find((i) =>
      i.label.includes('外部自定义 CSS'),
    );
    assert.ok(cssStatusItem && cssStatusItem.readOnly === true);
    assert.match(cssStatusItem.label, /文件可读/);
    assert.match(cssStatusItem.description ?? '', /监听中/);
    assert.match(cssStatusItem.detail ?? '', /解析路径：\/home\/user\/dotfiles\/link\.css/);
    assert.match(cssStatusItem.detail ?? '', /真实目标：\/home\/user\/repo\/real\.css/);
    assert.ok(
      watchingDiag.some((i) => i.actionId === 'openCustomCss'),
      '外部 CSS 可读时诊断面板应提供直开入口',
    );
    assert.ok(
      watchingDiag.some((i) => i.actionId === 'manageCustomCss'),
      '桌面端诊断面板应提供管理外部自定义 CSS 入口',
    );

    // 诊断面板：存在监听错误或重试状态时展示异常详情项且不暴露内部配置键
    const errorDiag = buildDiagnosticsMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: resolvedSnapshot,
      pendingReload: false,
      customCssSnapshot: {
        configured: true,
        configuredPath: './relative.css',
        pathValid: false,
        readable: false,
        watcherStatus: 'error',
        retryCount: 0,
        lastError: '外部自定义 CSS 路径必须为绝对路径或以 ~/ 开头的用户目录路径（当前配置：./relative.css）。',
      },
    });
    const errorStatusItem = errorDiag.find((i) =>
      i.label.includes('外部自定义 CSS：路径无效'),
    );
    assert.ok(errorStatusItem);
    assert.match(errorStatusItem.description ?? '', /监听异常/);
    const errorReasonItem = errorDiag.find((i) =>
      i.label.includes('外部自定义 CSS 最近异常'),
    );
    assert.ok(errorReasonItem && errorReasonItem.readOnly === true);
    assert.match(errorReasonItem.detail ?? '', /必须为绝对路径/);
    for (const item of errorDiag) {
      const combined = `${item.label} ${item.description ?? ''} ${item.detail ?? ''}`;
      assert.doesNotMatch(combined, /\bcustomCssPath\b/);
    }
  });

  it('buildDiagnosticsPlaceholder 应明确区分 Web 宿主、已探测到路径与未探测到路径三种场景', () => {
    const webPlaceholder = buildDiagnosticsPlaceholder({
      resolved: false,
      isPatched: false,
      hasBackup: false,
      unsupportedHost: true,
      errorMessage: '当前运行于浏览器 Web 宿主，仅支持本地桌面版编辑器注入样式。',
    });
    assert.match(webPlaceholder, /Web 宿主/);
    assert.match(webPlaceholder, /预览 CSS/);
    assert.match(webPlaceholder, /打开扩展设置/);
    assert.doesNotMatch(webPlaceholder, /未探测到 workbench\.html/);

    const resolvedPlaceholder = buildDiagnosticsPlaceholder(resolvedSnapshot);
    assert.match(resolvedPlaceholder, /复制路径/);
    assert.match(resolvedPlaceholder, /预览 CSS/);

    const missingPlaceholder = buildDiagnosticsPlaceholder({
      resolved: false,
      isPatched: false,
      hasBackup: false,
    });
    assert.match(missingPlaceholder, /未探测到 workbench\.html/);
    assert.match(missingPlaceholder, /打开扩展设置/);
  });

  it('主菜单顶部状态项在 5 种状态下路由契约严格一致，且命令与控制面板操作名映射完备', () => {
    // 1. 路径异常 -> showDiagnostics
    const pathErrorItems = buildMainMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        errorMessage: '未找到目标文件',
      },
      pendingReload: false,
    });
    const pathErrorTop = pathErrorItems.find((i) => i.actionId !== undefined);
    assert.equal(pathErrorTop?.actionId, 'showDiagnostics');
    assert.match(pathErrorTop?.label ?? '', /路径异常 — 点击进入路径诊断/);

    // 2. Web 宿主 -> showDiagnostics
    const webHostItems = buildMainMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        unsupportedHost: true,
      },
      pendingReload: false,
    });
    const webHostTop = webHostItems.find((i) => i.actionId !== undefined);
    assert.equal(webHostTop?.actionId, 'showDiagnostics');
    assert.match(webHostTop?.label ?? '', /不支持 Web 宿主/);

    // 3. 已启用 / 未注入 / 已禁用 -> toggleEnabled
    const enabledTop = buildMainMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: resolvedSnapshot,
      pendingReload: false,
    }).find((i) => i.actionId !== undefined);
    assert.equal(enabledTop?.actionId, 'toggleEnabled');

    const notInjectedTop = buildMainMenuItems({
      config: DEFAULT_CONFIG,
      snapshot: { ...resolvedSnapshot, isPatched: false },
      pendingReload: false,
    }).find((i) => i.actionId !== undefined);
    assert.equal(notInjectedTop?.actionId, 'toggleEnabled');

    const disabledTop = buildMainMenuItems({
      config: { ...DEFAULT_CONFIG, enabled: false },
      snapshot: { ...resolvedSnapshot, isPatched: false },
      pendingReload: false,
    }).find((i) => i.actionId !== undefined);
    assert.equal(disabledTop?.actionId, 'toggleEnabled');

    // 4. COMMAND_OPERATION_NAMES 与 package.json 全部 13 条命令标题逐条严格一致
    const pkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
    ) as {
      contributes: { commands: Array<{ command: string; title: string }> };
    };
    const commandKeys = Object.keys(COMMAND_IDS) as Array<
      keyof typeof COMMAND_IDS
    >;
    assert.equal(commandKeys.length, 13);
    assert.equal(Object.keys(COMMAND_OPERATION_NAMES).length, 13);
    for (const key of commandKeys) {
      const cmdId = COMMAND_IDS[key];
      const pkgCmd = pkg.contributes.commands.find(
        (item) => item.command === cmdId,
      );
      assert.ok(pkgCmd, `package.json 缺少命令：${cmdId}`);
      assert.equal(
        COMMAND_OPERATION_NAMES[key],
        pkgCmd.title,
        `COMMAND_OPERATION_NAMES.${key} 应与 package.json 标题一致`,
      );
    }

    // 5. CONTROL_PANEL_ACTION_OPERATION_NAMES 覆盖全部 19 项主菜单动作且非空、无品牌前缀重复
    const expectedActions: MainMenuActionId[] = [
      'toggleEnabled',
      'reapply',
      'selectPreset',
      'toggleModules',
      'exportProfile',
      'importProfile',
      'adjustBlur',
      'adjustOpacity',
      'adjustBorderRadius',
      'adjustMotion',
      'selectTabStyle',
      'selectCursorStyle',
      'selectThemeMode',
      'moreAppearance',
      'manageCustomCss',
      'openSettings',
      'resetConfig',
      'showDiagnostics',
      'previewCss',
    ];
    assert.equal(
      Object.keys(CONTROL_PANEL_ACTION_OPERATION_NAMES).length,
      expectedActions.length,
    );
    for (const actionId of expectedActions) {
      const opName = getControlPanelActionOperationName(actionId);
      assert.ok(typeof opName === 'string' && opName.trim().length > 0);
      assert.equal(opName.startsWith(BRAND_PREFIX), false);
    }
    assert.equal(
      CONTROL_PANEL_ACTION_OPERATION_NAMES.importProfile,
      COMMAND_OPERATION_NAMES.importProfile,
    );
    assert.equal(
      CONTROL_PANEL_ACTION_OPERATION_NAMES.reapply,
      COMMAND_OPERATION_NAMES.reapply,
    );
    assert.equal(
      CONTROL_PANEL_ACTION_OPERATION_NAMES.resetConfig,
      COMMAND_OPERATION_NAMES.resetConfig,
    );
    assert.equal(
      CONTROL_PANEL_ACTION_OPERATION_NAMES.manageCustomCss,
      COMMAND_OPERATION_NAMES.manageCustomCss,
    );
  });

  it('buildPresetPlaceholder 应按全局开关与重载策略返回准确的状态感知文案', () => {
    const disabledText = buildPresetPlaceholder({
      ...DEFAULT_CONFIG,
      enabled: false,
    });
    assert.match(disabledText, /仅保存配置/);

    const autoText = buildPresetPlaceholder({
      ...DEFAULT_CONFIG,
      enabled: true,
      reloadStrategy: 'auto',
    });
    assert.match(autoText, /自动重载窗口/);

    const noneText = buildPresetPlaceholder({
      ...DEFAULT_CONFIG,
      enabled: true,
      reloadStrategy: 'none',
    });
    assert.match(noneText, /手动重载窗口/);

    const promptText = buildPresetPlaceholder({
      ...DEFAULT_CONFIG,
      enabled: true,
      reloadStrategy: 'prompt',
    });
    assert.match(promptText, /提示重载/);
  });

  it('buildCustomCssTemplate 与 buildCustomCssMenuItems 应提供完整中文模板与外部 CSS 快捷动作', () => {
    const template = buildCustomCssTemplate();
    assert.match(template, /--teriri-blur/);
    assert.match(template, /--teriri-radius/);
    assert.match(template, /--teriri-list-radius/);
    assert.match(template, /--teriri-surface-bg/);
    assert.match(template, /--teriri-easing/);

    const unconfiguredItems = buildCustomCssMenuItems({
      configured: false,
      pathValid: true,
      readable: false,
      watcherStatus: 'idle',
      retryCount: 0,
    });
    assert.deepEqual(
      unconfiguredItems.map((i) => i.actionId).filter(Boolean),
      ['selectFile', 'createTemplate'],
    );

    const configuredItems = buildCustomCssMenuItems({
      configured: true,
      configuredPath: '~/custom.css',
      resolvedPath: '/home/user/custom.css',
      realTargetPath: '/home/user/custom.css',
      pathValid: true,
      readable: true,
      watcherStatus: 'watching',
      retryCount: 0,
    });
    assert.deepEqual(
      configuredItems.map((i) => i.actionId).filter(Boolean),
      ['openCurrent', 'selectFile', 'createTemplate', 'clearPath'],
    );
    for (const item of configuredItems) {
      const combined = `${item.label} ${item.description ?? ''} ${item.detail ?? ''}`;
      assert.doesNotMatch(combined, /\bcustomCssPath\b/);
    }
  });

  it('buildImportNoChangeNotice 应按是否存在非法键区分 warning/info 级别、补齐句末句号且避免括号嵌套', () => {
    // 1. 仅存在被拦截的非法配置（changedCount === 0）-> warning
    const allInvalid = parseProfileJson(
      JSON.stringify({
        schemaVersion: 1,
        settings: {
          'visual.blur': 'not-a-number',
          'motion.easing': 'bad-easing',
        },
      }),
      DEFAULT_CONFIG,
    );
    assert.equal(allInvalid.changedKeys.length, 0);
    const invalidNotice = buildImportNoChangeNotice(allInvalid);
    assert.equal(invalidNotice.level, 'warning');
    assert.match(
      invalidNotice.message,
      /^导入的配置档案未产生有效变更，未写入本机配置。已拦截 2 项/,
    );
    assert.ok(invalidNotice.message.endsWith('。'));
    assert.doesNotMatch(invalidNotice.message, /完全一致/);
    assert.doesNotMatch(invalidNotice.message, /（[^）]*（/);

    // 2. 同时存在被拦截的非法配置与被跳过的未知/受保护配置 -> warning
    const invalidAndIgnored = parseProfileJson(
      JSON.stringify({
        schemaVersion: 1,
        settings: {
          'visual.blur': DEFAULT_CONFIG.visual.blur,
          'motion.easing': 'bad-easing',
          workbenchHtmlPath: '/blocked/workbench.html',
        },
      }),
      DEFAULT_CONFIG,
    );
    assert.equal(invalidAndIgnored.changedKeys.length, 0);
    const mixedNotice = buildImportNoChangeNotice(invalidAndIgnored);
    assert.equal(mixedNotice.level, 'warning');
    assert.match(
      mixedNotice.message,
      /^导入的配置档案未产生有效变更，未写入本机配置。已自动跳过 1 项.*；已拦截 1 项.*。$/,
    );
    assert.doesNotMatch(mixedNotice.message, /（[^）]*（/);

    // 3. 无非法配置但存在被跳过的未知/受保护配置 -> info
    const onlyIgnored = parseProfileJson(
      JSON.stringify({
        schemaVersion: 1,
        settings: {
          'visual.blur': DEFAULT_CONFIG.visual.blur,
          unknownKey: 123,
        },
      }),
      DEFAULT_CONFIG,
    );
    assert.equal(onlyIgnored.changedKeys.length, 0);
    const ignoredNotice = buildImportNoChangeNotice(onlyIgnored);
    assert.equal(ignoredNotice.level, 'info');
    assert.match(
      ignoredNotice.message,
      /^导入的配置档案与当前本机配置完全一致，无需写入变更。已自动跳过 1 项.*。$/,
    );
    assert.doesNotMatch(ignoredNotice.message, /（[^）]*（/);

    // 4. 完全一致且无任何跳过或拦截 -> info，句末带句号
    const identical = parseProfileJson(
      JSON.stringify({
        schemaVersion: 1,
        settings: {
          'visual.blur': DEFAULT_CONFIG.visual.blur,
        },
      }),
      DEFAULT_CONFIG,
    );
    assert.equal(identical.changedKeys.length, 0);
    const identicalNotice = buildImportNoChangeNotice(identical);
    assert.equal(identicalNotice.level, 'info');
    assert.equal(
      identicalNotice.message,
      '导入的配置档案与当前本机配置完全一致，无需写入变更。',
    );
  });

  it('runSingleQuickPick、runMultiQuickPick 与 runValidatedInputBox 应正确处理返回按钮、选中、校验与资源释放', async () => {
    const backButton: MinimalQuickInputButton = { tooltip: '返回' };

    // 1. 单选返回按钮
    const singleBack = createFakeQuickPick<{ label: string; kind?: number }>();
    const singleBackPromise = runSingleQuickPick(
      singleBack.qp,
      [
        { label: '分组', kind: QUICK_PICK_SEPARATOR_KIND },
        { label: '选项 A' },
      ],
      { title: '测试单选', showBackButton: true },
      backButton,
    );
    assert.deepEqual(singleBack.qp.buttons, [backButton]);
    singleBack.triggerButton(backButton);
    assert.deepEqual(await singleBackPromise, { kind: 'back' });
    assert.equal(singleBack.getDisposed(), true);

    // 2. 单选选中项（且不显示返回按钮时 buttons 为空）
    const singlePick = createFakeQuickPick<{ label: string }>();
    const items = [{ label: '选项 A' }, { label: '选项 B' }];
    const singlePickPromise = runSingleQuickPick(
      singlePick.qp,
      items,
      { title: '独立命令', showBackButton: false },
      backButton,
    );
    assert.deepEqual(singlePick.qp.buttons, []);
    singlePick.qp.selectedItems = [items[1]];
    singlePick.triggerAccept();
    assert.deepEqual(await singlePickPromise, {
      kind: 'selected',
      item: items[1],
    });
    assert.equal(singlePick.getDisposed(), true);

    // 3. 多选初始化 picked 并返回选中集合
    const multiPick = createFakeQuickPick<{ label: string; picked?: boolean }>();
    const multiItems = [
      { label: '模块 1', picked: true },
      { label: '模块 2', picked: false },
    ];
    const multiPromise = runMultiQuickPick(
      multiPick.qp,
      multiItems,
      { title: '多选', showBackButton: true },
      backButton,
    );
    assert.deepEqual(multiPick.qp.selectedItems, [multiItems[0]]);
    multiPick.triggerAccept();
    assert.deepEqual(await multiPromise, {
      kind: 'selected',
      items: [multiItems[0]],
    });
    assert.equal(multiPick.getDisposed(), true);

    // 4. InputBox 校验失败阻止提交，修正后接受，并支持返回按钮
    const inputTest = createFakeInputBox();
    const inputPromise = runValidatedInputBox(
      inputTest.ib,
      {
        title: '测试输入',
        prompt: '请输入数字',
        value: '10',
        showBackButton: true,
        validateInput: (val) => (val === 'bad' ? '非法输入' : undefined),
      },
      backButton,
    );
    inputTest.setValue('bad');
    assert.equal(inputTest.ib.validationMessage, '非法输入');
    inputTest.triggerAccept();
    assert.equal(inputTest.getDisposed(), false);

    inputTest.setValue('20');
    assert.equal(inputTest.ib.validationMessage, undefined);
    inputTest.triggerAccept();
    assert.deepEqual(await inputPromise, { kind: 'accepted', value: '20' });
    assert.equal(inputTest.getDisposed(), true);
  });
});
