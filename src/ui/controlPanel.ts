import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  countEnabledModules,
  detectMatchingPreset,
  MODULE_METADATA,
  STYLE_PRESETS,
} from '../config/presets';
import { parseProfileJson, serializeProfile } from '../config/profile';
import { StyleService } from '../services/styleService';
import {
  CursorStyle,
  TabAnimationStyle,
  ThemeMode,
} from '../types';
import {
  parseValidatedNumberInput,
  validateNumberInput,
} from './inputValidation';

const TAB_STYLE_LABELS: Record<TabAnimationStyle, string> = {
  flip: '3D 翻转入场 (flip)',
  scale: '缩放弹出入场 (scale)',
  slide: '横向滑入入场 (slide)',
};

const CURSOR_STYLE_LABELS: Record<CursorStyle, string> = {
  rainbow: '彩虹流光渐变 (rainbow)',
  solid: '自定义单色光标 (solid)',
  default: '编辑器原生光标 (default)',
};

const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  auto: '自动适配深浅色 (auto)',
  dark: '强制深色玻璃 (dark)',
  light: '强制浅色玻璃 (light)',
};

const SOURCE_LABELS: Record<'custom' | 'appRoot' | 'systemScan', string> = {
  custom: '用户手动指定 (workbenchHtmlPath)',
  appRoot: '当前实例 appRoot 自动探测',
  systemScan: '系统标准安装目录扫描',
};

interface ActionQuickPickItem extends vscode.QuickPickItem {
  action?: () => Promise<void>;
}

/**
 * 一站式快捷控制面板（QuickPick 主菜单）
 */
export async function openControlPanel(service: StyleService): Promise<void> {
  const config = service.readConfig();
  const snapshot = service.inspectInjectionStatus(config);
  const enabledCount = countEnabledModules(config.modules);
  const totalCount = MODULE_METADATA.length;
  const matchedPreset = detectMatchingPreset(config);
  const pendingSuffix = service.isPendingReload() ? '（待重载窗口）' : '';
  const isEffectivelyEnabled =
    config.enabled && snapshot.resolved && snapshot.isPatched;
  const isNotInjected =
    config.enabled && (!snapshot.resolved || !snapshot.isPatched);

  let toggleLabel: string;
  let toggleDetail: string;
  if (isEffectivelyEnabled) {
    toggleLabel = '$(pass-filled) 当前状态：已启用 — 点击禁用并还原';
    toggleDetail = '禁用全局开关并安全还原原始 workbench.html';
  } else if (isNotInjected) {
    toggleLabel = '$(warning) 当前状态：配置已启用但未注入 — 点击立即应用';
    toggleDetail = snapshot.resolved
      ? '立即按当前配置生成并注入 Teriri 样式到 workbench.html'
      : '尚未探测到 workbench.html，点击尝试应用或在设置中指定路径';
  } else {
    toggleLabel = '$(circle-slash) 当前状态：已禁用 — 点击启用并应用';
    toggleDetail = '启用全局开关并重新生成注入 Teriri 样式';
  }

  const items: ActionQuickPickItem[] = [
    {
      label: '当前状态与一键开关',
      kind: vscode.QuickPickItemKind.Separator,
    },
    {
      label: toggleLabel,
      description: pendingSuffix,
      detail: toggleDetail,
      action: () => service.toggleEnabled(),
    },
    {
      label: '$(refresh) 重新应用样式',
      description: `已启用 ${enabledCount}/${totalCount} 个模块`,
      detail: '立即根据当前配置重新生成 CSS 并幂等更新注入',
      action: () => service.applyCurrentStyle({ reasonLabel: '手动重新应用' }),
    },

    {
      label: '预设方案与模块控制',
      kind: vscode.QuickPickItemKind.Separator,
    },
    {
      label: '$(sparkle) 切换预设方案',
      description: matchedPreset ? `当前：${matchedPreset.name}` : '当前：自定义配置',
      detail: '在 5 套内置中文预设（均衡默认 / 极致毛玻璃 / 轻量极速 / 静态无动效 / 炫彩经典）间一键切换',
      action: () => selectPresetFlow(service),
    },
    {
      label: '$(checklist) 快速开关样式模块',
      description: `已启用 ${enabledCount}/${totalCount}`,
      detail: `多选勾选或取消 ${totalCount} 个 UI 区域的独立样式与动效模块`,
      action: () => toggleModulesFlow(service),
    },
    {
      label: '$(export) 导出配置档案 (JSON)',
      detail: '将当前 Teriri 样式、动效与模块配置导出为标准 JSON 档案，便于跨设备迁移或共享',
      action: () => exportProfileFlow(service),
    },
    {
      label: '$(cloud-download) 导入配置档案 (JSON)',
      detail: '从标准 JSON 档案校验、清洗并批量应用配置（自动保护本机 workbench.html 路径）',
      action: () => importProfileFlow(service),
    },

    {
      label: '常用视觉与动效快捷调节',
      kind: vscode.QuickPickItemKind.Separator,
    },
    {
      label: '$(eye) 调节毛玻璃模糊度',
      description: `${config.visual.blur} px`,
      detail: '调整背景模糊半径（范围 0–40 px）',
      action: () => adjustNumberSetting(service, {
        title: '调节毛玻璃模糊度 (visual.blur)',
        configKey: 'visual.blur',
        unit: 'px',
        min: 0,
        max: 40,
        current: config.visual.blur,
        presets: [
          { label: '0 px（关闭模糊）', value: 0 },
          { label: '6 px（轻度模糊 · 轻量极速）', value: 6 },
          { label: '12 px（均衡默认）', value: 12 },
          { label: '18 px（明显毛玻璃）', value: 18 },
          { label: '24 px（极致毛玻璃）', value: 24 },
          { label: '32 px（重度磨砂）', value: 32 },
        ],
      }),
    },
    {
      label: '$(symbol-color) 调节背景不透明度',
      description: `${config.visual.opacity}`,
      detail: '调整浮层与弹窗容器不透明度（范围 0–1，越小越通透）',
      action: () => adjustNumberSetting(service, {
        title: '调节背景不透明度 (visual.opacity)',
        configKey: 'visual.opacity',
        unit: '',
        min: 0,
        max: 1,
        current: config.visual.opacity,
        presets: [
          { label: '0.08（极度通透）', value: 0.08 },
          { label: '0.12（极致毛玻璃）', value: 0.12 },
          { label: '0.2（均衡默认）', value: 0.2 },
          { label: '0.35（适中可读）', value: 0.35 },
          { label: '0.5（半透明偏实）', value: 0.5 },
          { label: '0.75（高对比度）', value: 0.75 },
        ],
      }),
    },
    {
      label: '$(symbol-misc) 调节浮层圆角半径',
      description: `${config.visual.borderRadius} px`,
      detail: '调整弹窗、菜单、代码提示框与悬停浮层圆角（范围 0–28 px）',
      action: () => adjustNumberSetting(service, {
        title: '调节浮层圆角半径 (visual.borderRadius)',
        configKey: 'visual.borderRadius',
        unit: 'px',
        min: 0,
        max: 28,
        current: config.visual.borderRadius,
        presets: [
          { label: '0 px（直角风格）', value: 0 },
          { label: '6 px（微圆角）', value: 6 },
          { label: '12 px（均衡默认）', value: 12 },
          { label: '16 px（柔和圆角）', value: 16 },
          { label: '20 px（大圆角）', value: 20 },
          { label: '24 px（极致圆润）', value: 24 },
        ],
      }),
    },
    {
      label: '$(play-circle) 动效开关与时长倍率',
      description: config.motion.enabled
        ? `已开启 · ${config.motion.durationScale}x`
        : '已关闭（静态模式）',
      detail: '快速开关全局动画，或调节动画播放速度倍率（0.2–3.0）',
      action: () => adjustMotionFlow(service),
    },
    {
      label: '$(browser) 切换标签页动效风格',
      description: TAB_STYLE_LABELS[config.motion.tabStyle],
      detail: '选择新建标签页时的入场动画（3D 翻转 / 缩放弹出 / 横向滑入）',
      action: () => selectTabStyleFlow(service),
    },
    {
      label: '$(edit) 切换光标视觉风格',
      description: CURSOR_STYLE_LABELS[config.cursor.style],
      detail: '在彩虹流光、自定义单色与原生光标之间切换',
      action: () => selectCursorStyleFlow(service),
    },
    {
      label: '$(color-mode) 切换主题适配模式',
      description: THEME_MODE_LABELS[config.theme.mode],
      detail: '设置毛玻璃色调与阴影的深浅色适配策略（自动 / 深色 / 浅色）',
      action: () => selectThemeModeFlow(service),
    },
    {
      label: '$(smiley) 切换侧边栏 Emoji 指示图标',
      description: config.sidebar.showEmojiIndicator ? '已开启（🔍 / 👈）' : '已关闭（简洁对齐）',
      detail: '控制在资源管理器选中或悬停文件项右侧是否显示经典 Emoji 指示图标',
      action: () =>
        service.updateSettingsBatch(
          { 'sidebar.showEmojiIndicator': !config.sidebar.showEmojiIndicator },
          {
            applyAfter: true,
            reasonLabel: !config.sidebar.showEmojiIndicator
              ? '已开启侧边栏 Emoji 指示图标'
              : '已关闭侧边栏 Emoji 指示图标',
          },
        ),
    },

    {
      label: '维护与诊断',
      kind: vscode.QuickPickItemKind.Separator,
    },
    {
      label: '$(gear) 打开扩展设置页',
      detail: '在 VS Code 设置界面中浏览并调整全部 Teriri 样式配置项',
      action: () => service.openSettings(),
    },
    {
      label: '$(discard) 恢复默认配置',
      detail: '将所有 Teriri 样式配置重置为初始默认值并重新应用',
      action: () => resetConfigFlow(service),
    },
    {
      label: '$(info) 查看 workbench.html 路径与注入状态',
      detail: '诊断当前探测到的目标文件路径、注入标记与纯净备份状态',
      action: () => showDiagnosticsFlow(service),
    },
    {
      label: '$(code) 预览当前生成的 CSS',
      detail: '在新编辑器标签页中查看当前配置生成的完整 CSS（不修改 workbench.html）',
      action: () => service.previewGeneratedCss(),
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: 'Teriri Custom Style — 快捷控制面板',
    placeHolder: '选择操作、预设或要调节的样式参数…',
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (picked?.action) {
    await picked.action();
  }
}

/**
 * 预设方案选择子菜单
 */
export async function selectPresetFlow(service: StyleService): Promise<void> {
  const config = service.readConfig();
  const currentPreset = detectMatchingPreset(config);

  const items = STYLE_PRESETS.map((preset) => ({
    label:
      currentPreset?.id === preset.id
        ? `$(check) ${preset.name}`
        : `$(sparkle) ${preset.name}`,
    description: currentPreset?.id === preset.id ? '当前已应用' : preset.summary,
    detail: preset.detail,
    preset,
  }));

  const picked = await vscode.window.showQuickPick(items, {
    title: 'Teriri 样式：切换预设方案',
    placeHolder: '选择一套预设方案并立即应用（将批量写入对应参数并提示重载）',
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (!picked) {
    return;
  }

  await service.updateSettingsBatch(
    { ...picked.preset.values },
    {
      applyAfter: true,
      reasonLabel: `已切换预设「${picked.preset.name}」`,
    },
  );
}

/**
 * 样式模块多选开关面板（canPickMany: true）
 */
export async function toggleModulesFlow(service: StyleService): Promise<void> {
  const config = service.readConfig();

  const items = MODULE_METADATA.map((mod) => ({
    label: mod.label,
    description: mod.configKey,
    detail: mod.description,
    picked: config.modules[mod.key],
    mod,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    title: 'Teriri 样式：快速开关样式模块（多选）',
    placeHolder: '勾选需要启用的模块，按 Enter 保存并应用',
    canPickMany: true,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (!selected) {
    return;
  }

  const selectedKeys = new Set(selected.map((item) => item.mod.key));
  const updates: Record<string, boolean> = {};
  for (const mod of MODULE_METADATA) {
    updates[mod.configKey] = selectedKeys.has(mod.key);
  }

  await service.updateSettingsBatch(updates, {
    applyAfter: true,
    reasonLabel: `已更新模块配置（共启用 ${selectedKeys.size}/${MODULE_METADATA.length} 个模块）`,
  });
}

/**
 * 导出标准 JSON 配置档案流程
 */
export async function exportProfileFlow(service: StyleService): Promise<void> {
  const config = service.readConfig();
  let includeCustomCssPath = false;

  if (config.customCssPath.trim().length > 0) {
    const pathChoice = await vscode.window.showQuickPick(
      [
        {
          label: '$(shield) 不包含本地 customCssPath（推荐）',
          description: '适合跨设备或团队共享，避免暴露本机路径',
          include: false,
        },
        {
          label: '$(file-code) 包含当前 customCssPath 路径',
          description: config.customCssPath,
          include: true,
        },
      ],
      {
        title: 'Teriri 样式：导出配置档案选项',
        placeHolder: '检测到已配置外部自定义 CSS 路径，是否写入导出档案？',
      },
    );
    if (!pathChoice) {
      return;
    }
    includeCustomCssPath = pathChoice.include;
  }

  const defaultUri = vscode.Uri.file(
    path.join(os.homedir(), 'teriri-style-profile.json'),
  );
  const targetUri = await vscode.window.showSaveDialog({
    defaultUri,
    filters: { 'Teriri 配置档案 (JSON)': ['json'] },
    saveLabel: '导出配置档案',
    title: 'Teriri 样式：导出配置档案 (JSON)',
  });

  if (!targetUri) {
    return;
  }

  const serialized = serializeProfile(config, { includeCustomCssPath });
  await fs.promises.writeFile(targetUri.fsPath, serialized, 'utf8');
  void Promise.resolve(
    vscode.window.showInformationMessage(
      `已成功导出 Teriri 配置档案：${targetUri.fsPath}`,
    ),
  ).catch(() => {
    // 忽略信息通知自身异常
  });
}

/**
 * 导入标准 JSON 配置档案流程
 */
export async function importProfileFlow(service: StyleService): Promise<void> {
  const selectedUris = await vscode.window.showOpenDialog({
    canSelectMany: false,
    canSelectFiles: true,
    canSelectFolders: false,
    filters: { 'Teriri 配置档案 (JSON)': ['json'] },
    openLabel: '导入配置档案',
    title: 'Teriri 样式：导入配置档案 (JSON)',
  });

  if (!selectedUris || selectedUris.length === 0) {
    return;
  }

  const sourcePath = selectedUris[0].fsPath;
  const rawContent = await fs.promises.readFile(sourcePath, 'utf8');
  const parsed = parseProfileJson(rawContent, service.readConfig());
  const appliedCount = Object.keys(parsed.settingsToApply).length;

  await service.updateSettingsBatch(parsed.settingsToApply, {
    applyAfter: true,
    reasonLabel: `已导入配置档案（共应用 ${appliedCount} 项配置）`,
  });

  if (parsed.ignoredKeys.length > 0) {
    void Promise.resolve(
      vscode.window.showInformationMessage(
        `Teriri 样式导入提示：已自动跳过受保护的本机路径或未知配置项（${parsed.ignoredKeys.join(', ')}）。`,
      ),
    ).catch(() => {
      // 忽略信息通知自身异常
    });
  }
}

/**
 * 恢复默认配置确认流程
 */
export async function resetConfigFlow(service: StyleService): Promise<void> {
  const confirmBtn = '确认恢复默认';
  const choice = await vscode.window.showWarningMessage(
    '确定要将全部 Teriri 样式配置恢复为默认值并重新应用吗？自定义参数与自定义 CSS 将被重置。',
    { modal: true },
    confirmBtn,
  );
  if (choice !== confirmBtn) {
    return;
  }
  await service.resetAllSettings();
}

/**
 * 查看探测到的 workbench.html 路径与注入状态诊断面板
 */
export async function showDiagnosticsFlow(
  service: StyleService,
): Promise<void> {
  const config = service.readConfig();
  const snapshot = service.inspectInjectionStatus(config);
  const enabledCount = countEnabledModules(config.modules);

  if (!snapshot.resolved) {
    const openSettingsBtn = '打开扩展设置';
    const choice = await vscode.window.showWarningMessage(
      `未能探测到 workbench.html：${snapshot.errorMessage ?? '未知原因'}。请在设置项 teririStyle.workbenchHtmlPath 中手动指定路径。`,
      openSettingsBtn,
    );
    if (choice === openSettingsBtn) {
      await service.openSettings();
    }
    return;
  }

  const items: Array<vscode.QuickPickItem & { action?: () => Promise<void> }> = [
    {
      label: '$(file-code) 目标 workbench.html 路径',
      description: '点击复制路径',
      detail: snapshot.targetPath,
      action: async () => {
        if (snapshot.targetPath) {
          await vscode.env.clipboard.writeText(snapshot.targetPath);
          void vscode.window.showInformationMessage('已复制 workbench.html 路径到剪贴板。');
        }
      },
    },
    {
      label: '$(search) 路径探测来源',
      description: snapshot.source ? SOURCE_LABELS[snapshot.source] : '未知',
    },
    {
      label: snapshot.isPatched
        ? '$(pass-filled) 注入状态：已注入 Teriri 样式区块'
        : '$(circle-outline) 注入状态：未注入',
      description: service.isPendingReload() ? '存在待重载更改' : '与当前磁盘一致',
    },
    {
      label: snapshot.hasBackup
        ? '$(shield) 纯净备份文件：已存在 (.teriri-backup)'
        : '$(info) 纯净备份文件：尚未创建',
      description: `全局开关：${config.enabled ? '已启用' : '已禁用'} · 模块：${enabledCount}/${MODULE_METADATA.length}`,
    },
    {
      label: '$(code) 预览当前生成的 CSS',
      detail: '在新编辑器标签页中查看当前配置生成的完整 CSS（不修改 workbench.html）',
      action: () => service.previewGeneratedCss(),
    },
    {
      label: '$(gear) 打开扩展设置页',
      detail: '修改自定义路径、重载策略或自动联动选项',
      action: () => service.openSettings(),
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: 'Teriri 样式：注入路径与状态诊断',
    placeHolder: '点击路径项可复制到剪贴板，或按 Esc 关闭',
  });

  if (picked?.action) {
    await picked.action();
  }
}

async function adjustNumberSetting(
  service: StyleService,
  opts: {
    title: string;
    configKey: string;
    unit: string;
    min: number;
    max: number;
    current: number;
    presets: Array<{ label: string; value: number }>;
  },
): Promise<void> {
  const customSentinel = Number.NaN;
  const items = [
    ...opts.presets.map((p) => ({
      label: p.value === opts.current ? `$(check) ${p.label}` : p.label,
      description: p.value === opts.current ? '当前值' : undefined,
      value: p.value,
    })),
    {
      label: '$(edit) 自定义数值…',
      description: `当前：${opts.current}${opts.unit ? ` ${opts.unit}` : ''}（范围 ${opts.min}–${opts.max}）`,
      value: customSentinel,
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: opts.title,
    placeHolder: `选择推荐档位或输入自定义数值（${opts.min}–${opts.max}）`,
  });

  if (!picked) {
    return;
  }

  let nextValue = picked.value;
  if (Number.isNaN(nextValue)) {
    const raw = await vscode.window.showInputBox({
      title: opts.title,
      prompt: `请输入 ${opts.min} 到 ${opts.max} 之间的数值`,
      value: String(opts.current),
      validateInput: (text) => validateNumberInput(text, opts.min, opts.max),
    });
    if (raw === undefined) {
      return;
    }
    const parsed = parseValidatedNumberInput(raw, opts.min, opts.max);
    if (parsed === undefined) {
      return;
    }
    nextValue = parsed;
  }

  await service.updateSettingsBatch(
    { [opts.configKey]: nextValue },
    {
      applyAfter: true,
      reasonLabel: `已更新 ${opts.configKey} = ${nextValue}${opts.unit}`,
    },
  );
}

async function adjustMotionFlow(service: StyleService): Promise<void> {
  const config = service.readConfig();

  const items: Array<vscode.QuickPickItem & { action: () => Promise<void> }> = [
    {
      label: config.motion.enabled
        ? '$(debug-pause) 关闭全部动效（切换为静态模式）'
        : '$(play) 开启全部动效',
      description: config.motion.enabled ? '当前已开启' : '当前已关闭',
      action: () =>
        service.updateSettingsBatch(
          { 'motion.enabled': !config.motion.enabled },
          {
            applyAfter: true,
            reasonLabel: !config.motion.enabled ? '已开启动效' : '已关闭动效',
          },
        ),
    },
    {
      label: '$(dashboard) 极速动画 (0.5x)',
      description:
        config.motion.enabled && config.motion.durationScale === 0.5
          ? '当前档位'
          : '更短时长，响应更干脆',
      action: () =>
        service.updateSettingsBatch(
          { 'motion.enabled': true, 'motion.durationScale': 0.5 },
          { applyAfter: true, reasonLabel: '已设置动效倍率为 0.5x' },
        ),
    },
    {
      label: '$(dashboard) 轻快动画 (0.75x)',
      description:
        config.motion.enabled && config.motion.durationScale === 0.75
          ? '当前档位'
          : undefined,
      action: () =>
        service.updateSettingsBatch(
          { 'motion.enabled': true, 'motion.durationScale': 0.75 },
          { applyAfter: true, reasonLabel: '已设置动效倍率为 0.75x' },
        ),
    },
    {
      label: '$(dashboard) 标准速度 (1.0x)',
      description:
        config.motion.enabled && config.motion.durationScale === 1
          ? '当前档位'
          : '默认推荐速度',
      action: () =>
        service.updateSettingsBatch(
          { 'motion.enabled': true, 'motion.durationScale': 1 },
          { applyAfter: true, reasonLabel: '已设置动效倍率为 1.0x' },
        ),
    },
    {
      label: '$(dashboard) 舒缓流畅 (1.35x)',
      description:
        config.motion.enabled && config.motion.durationScale === 1.35
          ? '当前档位'
          : '动效过渡更从容',
      action: () =>
        service.updateSettingsBatch(
          { 'motion.enabled': true, 'motion.durationScale': 1.35 },
          { applyAfter: true, reasonLabel: '已设置动效倍率为 1.35x' },
        ),
    },
    {
      label: '$(edit) 自定义时长倍率…',
      description: `当前：${config.motion.durationScale}x（范围 0.2–3.0）`,
      action: async () => {
        const raw = await vscode.window.showInputBox({
          title: '自定义动效时长倍率 (motion.durationScale)',
          prompt: '请输入 0.2 到 3 之间的倍率（小于 1 更快，大于 1 更慢）',
          value: String(config.motion.durationScale),
          validateInput: (text) => validateNumberInput(text, 0.2, 3),
        });
        if (raw === undefined) {
          return;
        }
        const val = parseValidatedNumberInput(raw, 0.2, 3);
        if (val === undefined) {
          return;
        }
        await service.updateSettingsBatch(
          { 'motion.enabled': true, 'motion.durationScale': val },
          { applyAfter: true, reasonLabel: `已设置动效倍率为 ${val}x` },
        );
      },
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: 'Teriri 样式：动效开关与时长倍率',
    placeHolder: '选择关闭/开启动效，或调整动画时长倍率',
  });

  if (picked) {
    await picked.action();
  }
}

async function selectTabStyleFlow(service: StyleService): Promise<void> {
  const current = service.readConfig().motion.tabStyle;
  const options: TabAnimationStyle[] = ['flip', 'scale', 'slide'];
  const picked = await vscode.window.showQuickPick(
    options.map((value) => ({
      label:
        value === current
          ? `$(check) ${TAB_STYLE_LABELS[value]}`
          : TAB_STYLE_LABELS[value],
      description: value === current ? '当前风格' : undefined,
      value,
    })),
    {
      title: 'Teriri 样式：切换标签页动效风格',
      placeHolder: '选择新建标签页时的动画风格',
    },
  );

  if (!picked) {
    return;
  }

  await service.updateSettingsBatch(
    { 'motion.tabStyle': picked.value },
    {
      applyAfter: true,
      reasonLabel: `已切换标签页动效为 ${TAB_STYLE_LABELS[picked.value]}`,
    },
  );
}

async function selectCursorStyleFlow(service: StyleService): Promise<void> {
  const current = service.readConfig().cursor.style;
  const options: CursorStyle[] = ['rainbow', 'solid', 'default'];
  const picked = await vscode.window.showQuickPick(
    options.map((value) => ({
      label:
        value === current
          ? `$(check) ${CURSOR_STYLE_LABELS[value]}`
          : CURSOR_STYLE_LABELS[value],
      description: value === current ? '当前风格' : undefined,
      value,
    })),
    {
      title: 'Teriri 样式：切换光标视觉风格',
      placeHolder: '选择编辑器光标样式',
    },
  );

  if (!picked) {
    return;
  }

  await service.updateSettingsBatch(
    { 'cursor.style': picked.value },
    {
      applyAfter: true,
      reasonLabel: `已切换光标风格为 ${CURSOR_STYLE_LABELS[picked.value]}`,
    },
  );
}

async function selectThemeModeFlow(service: StyleService): Promise<void> {
  const current = service.readConfig().theme.mode;
  const options: ThemeMode[] = ['auto', 'dark', 'light'];
  const picked = await vscode.window.showQuickPick(
    options.map((value) => ({
      label:
        value === current
          ? `$(check) ${THEME_MODE_LABELS[value]}`
          : THEME_MODE_LABELS[value],
      description: value === current ? '当前模式' : undefined,
      value,
    })),
    {
      title: 'Teriri 样式：切换主题适配模式',
      placeHolder: '选择毛玻璃与阴影的深浅色适配模式',
    },
  );

  if (!picked) {
    return;
  }

  await service.updateSettingsBatch(
    { 'theme.mode': picked.value },
    {
      applyAfter: true,
      reasonLabel: `已切换主题适配模式为 ${THEME_MODE_LABELS[picked.value]}`,
    },
  );
}
