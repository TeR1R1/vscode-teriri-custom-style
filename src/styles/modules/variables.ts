import { DEFAULT_CONFIG, EASING_CURVES } from '../../config/defaults';
import { ModuleToggleConfig, TeririStyleConfig } from '../../types';
import { sanitizeCssColor } from '../sanitizer';

/** 计算按倍率缩放后的毫秒值（保留整数毫秒） */
export function scaleDuration(baseMs: number, scale: number): number {
  return Math.max(10, Math.round(baseMs * scale));
}

/** 单套主题语义令牌结构（统一驱动 :root、深浅色与高对比度块渲染） */
interface ThemeTokenSet {
  readonly cursorColor?: string;
  readonly cursorRainbowOutline: string;
  readonly cursorRainbowAccent: string;
  readonly cursorRainbowGlow: string;
  readonly surfaceBg: string;
  readonly inputBg: string;
  readonly chromeBg: string;
  readonly statusBarBg: string;
  readonly statusBarDebuggingBg: string;
  readonly statusBarNoFolderBg: string;
  readonly activityBarBg: string;
  readonly titleBarBg: string;
  readonly titleBarInactiveBg: string;
  readonly panelBg: string;
  readonly stickyBg: string;
  readonly borderColor: string;
  readonly shadowColor: string;
  readonly submenuBg: string;
  readonly overlayBg: string;
  readonly dialogBackdropBg: string;
  readonly textGlow: string;
  readonly textShadowActive: string;
}

/**
 * 动态拼装 backdrop-filter 滤镜函数列表并剔除恒等项（blur(0px)、brightness(100%)、saturate(100%)）；
 * 当全部滤镜项均为空时直接返回 none，避免 Chromium 创建无意义的 Backdrop Root 合成层。
 */
function buildBackdropFilterValue(
  blurVarName: string,
  blurPx: number,
  brightness: number,
  saturate: number,
): string {
  const filters: string[] = [];
  if (blurPx > 0) {
    filters.push(`blur(var(${blurVarName}))`);
  }
  if (brightness !== 100) {
    filters.push('brightness(var(--teriri-brightness))');
  }
  if (saturate !== 100) {
    filters.push('saturate(var(--teriri-saturate))');
  }
  return filters.length > 0 ? filters.join(' ') : 'none';
}

/** 生成毛玻璃档位复合变量声明（主档、柔和档、强档及语义别名） */
function buildBackdropLines(
  blur: number,
  blurSoft: number,
  blurStrong: number,
  brightness: number,
  saturate: number,
): string[] {
  return [
    `  --teriri-backdrop: ${buildBackdropFilterValue('--teriri-blur', blur, brightness, saturate)};`,
    `  --teriri-backdrop-soft: ${buildBackdropFilterValue('--teriri-blur-soft', blurSoft, brightness, saturate)};`,
    `  --teriri-backdrop-strong: ${buildBackdropFilterValue('--teriri-blur-strong', blurStrong, brightness, saturate)};`,
    '  --teriri-backdrop-elevated: var(--teriri-backdrop-strong);',
    '  --teriri-backdrop-subtle: var(--teriri-backdrop-soft);',
  ];
}

/**
 * 统一渲染主题语义令牌：
 * - 完整保留公共扩展令牌（surface-bg / chrome-bg / border-color / shadow-color 等）；
 * - 仅由单一模块消费的私有背景变量按对应模块开关按需输出，减少冗余变量声明。
 */
function renderThemeTokenLines(
  tokens: ThemeTokenSet,
  modules: ModuleToggleConfig,
): string[] {
  const result: string[] = [];
  if (tokens.cursorColor !== undefined) {
    result.push(`  --teriri-cursor-color: ${tokens.cursorColor};`);
  }
  result.push(
    `  --teriri-cursor-rainbow-outline: ${tokens.cursorRainbowOutline};`,
    `  --teriri-cursor-rainbow-accent: ${tokens.cursorRainbowAccent};`,
    `  --teriri-cursor-rainbow-glow: ${tokens.cursorRainbowGlow};`,
    `  --teriri-surface-bg: ${tokens.surfaceBg};`,
    `  --teriri-input-bg: ${tokens.inputBg};`,
    `  --teriri-chrome-bg: ${tokens.chromeBg};`,
  );
  if (modules.statusBar) {
    result.push(
      `  --teriri-statusbar-bg: ${tokens.statusBarBg};`,
      `  --teriri-statusbar-debugging-bg: ${tokens.statusBarDebuggingBg};`,
      `  --teriri-statusbar-nofolder-bg: ${tokens.statusBarNoFolderBg};`,
    );
  }
  if (modules.activityBar) {
    result.push(`  --teriri-activitybar-bg: ${tokens.activityBarBg};`);
  }
  if (modules.titleBar) {
    result.push(
      `  --teriri-titlebar-bg: ${tokens.titleBarBg};`,
      `  --teriri-titlebar-inactive-bg: ${tokens.titleBarInactiveBg};`,
    );
  }
  if (modules.panel) {
    result.push(`  --teriri-panel-bg: ${tokens.panelBg};`);
  }
  if (modules.editor) {
    result.push(`  --teriri-sticky-bg: ${tokens.stickyBg};`);
  }
  result.push(
    `  --teriri-border-color: ${tokens.borderColor};`,
    `  --teriri-shadow-color: ${tokens.shadowColor};`,
  );
  if (modules.menus) {
    result.push(`  --teriri-submenu-bg: ${tokens.submenuBg};`);
  }
  result.push(
    `  --teriri-overlay-bg: ${tokens.overlayBg};`,
    `  --teriri-dialog-backdrop-bg: ${tokens.dialogBackdropBg};`,
    `  --teriri-text-glow: ${tokens.textGlow};`,
    `  --teriri-text-shadow-active: ${tokens.textShadowActive};`,
  );
  return result;
}

/** 渲染高对比度无障碍防护主题块 */
function renderHighContrastBlock(
  selector: string,
  tokens: ThemeTokenSet,
  modules: ModuleToggleConfig,
): string[] {
  return [
    `${selector} {`,
    '  --teriri-blur: 0px;',
    '  --teriri-blur-soft: 0px;',
    '  --teriri-blur-strong: 0px;',
    '  --teriri-brightness: 100%;',
    '  --teriri-saturate: 100%;',
    ...renderThemeTokenLines(tokens, modules),
    '  --teriri-backdrop: none;',
    '  --teriri-backdrop-soft: none;',
    '  --teriri-backdrop-strong: none;',
    '  --teriri-backdrop-elevated: none;',
    '  --teriri-backdrop-subtle: none;',
    '  --teriri-overlay-border: 1px solid var(--teriri-border-color);',
    '  --teriri-overlay-shadow-elevated: none;',
    '  --teriri-overlay-shadow-subtle: none;',
    '}',
  ];
}

/**
 * 生成全局 CSS 自定义属性与深浅色主题自适应变量块。
 */
export function buildCssVariables(
  config: TeririStyleConfig,
  detectedColorTheme?: 'dark' | 'light',
): string {
  const { visual, motion, theme, modules } = config;
  const durationBase = motion.enabled
    ? scaleDuration(motion.baseDuration, motion.durationScale)
    : 0;
  const durationFast = motion.enabled
    ? scaleDuration(Math.round(motion.baseDuration * 0.67), motion.durationScale)
    : 0;
  const durationQuick = motion.enabled
    ? scaleDuration(Math.round(motion.baseDuration * 0.33), motion.durationScale)
    : 0;
  const durationSlow = motion.enabled
    ? scaleDuration(Math.round(motion.baseDuration * 1.67), motion.durationScale)
    : 0;
  const easing = EASING_CURVES[motion.easing];

  const blurStrong = Math.min(48, Math.round(visual.blur * 1.5));
  const blurSoft = Math.max(0, Math.round(visual.blur * 0.7));
  const radiusSm =
    visual.borderRadius > 0
      ? Math.max(4, Math.round(visual.borderRadius * 0.67))
      : 0;
  const panelRadius = Math.min(28, Math.round(visual.borderRadius * 1.5));

  const safeCursorColor = sanitizeCssColor(
    config.cursor.color,
    DEFAULT_CONFIG.cursor.color,
  );
  const isDefaultCursorColor =
    safeCursorColor.toLowerCase() === DEFAULT_CONFIG.cursor.color.toLowerCase();
  const darkCursorColor = isDefaultCursorColor
    ? DEFAULT_CONFIG.cursor.color
    : safeCursorColor;
  const lightCursorColor = isDefaultCursorColor ? '#006d77' : safeCursorColor;

  const darkSurfacePercent = Math.round(
    Math.min(0.92, Math.max(visual.opacity, 0.35)) * 100,
  );
  const darkInputPercent = Math.round(
    Math.min(0.85, Math.max(0.55, visual.opacity + 0.4)) * 100,
  );
  const darkChromePercent = Math.round(
    Math.min(0.88, Math.max(0.62, visual.opacity + 0.55)) * 100,
  );
  const darkSubmenuPercent = Math.round(
    Math.min(0.96, Math.max(0.75, visual.opacity + 0.65)) * 100,
  );
  const darkOverlay = 'rgba(0, 0, 0, 0.28)';
  const darkTokens: ThemeTokenSet = {
    cursorColor: darkCursorColor,
    cursorRainbowOutline: '#00e5ff',
    cursorRainbowAccent: '#ff00ff',
    cursorRainbowGlow: 'rgba(0, 229, 255, 0.75)',
    surfaceBg: `color-mix(in srgb, var(--vscode-editorWidget-background, #282c34) ${darkSurfacePercent}%, transparent)`,
    inputBg: `color-mix(in srgb, var(--vscode-input-background, #3c3c3c) ${darkInputPercent}%, transparent)`,
    chromeBg: `color-mix(in srgb, var(--vscode-sideBar-background, var(--vscode-editor-background, #1e1e1e)) ${darkChromePercent}%, transparent)`,
    statusBarBg: `color-mix(in srgb, var(--vscode-statusBar-background, var(--vscode-sideBar-background, #1e1e1e)) ${darkChromePercent}%, transparent)`,
    statusBarDebuggingBg: `color-mix(in srgb, var(--vscode-statusBar-debuggingBackground, #cc6633) ${darkChromePercent}%, transparent)`,
    statusBarNoFolderBg: `color-mix(in srgb, var(--vscode-statusBar-noFolderBackground, #68217a) ${darkChromePercent}%, transparent)`,
    activityBarBg: `color-mix(in srgb, var(--vscode-activityBar-background, var(--vscode-sideBar-background, #1e1e1e)) ${darkChromePercent}%, transparent)`,
    titleBarBg: `color-mix(in srgb, var(--vscode-titleBar-activeBackground, var(--vscode-sideBar-background, #1e1e1e)) ${darkChromePercent}%, transparent)`,
    titleBarInactiveBg: `color-mix(in srgb, var(--vscode-titleBar-inactiveBackground, var(--vscode-titleBar-activeBackground, var(--vscode-sideBar-background, #1e1e1e))) ${darkChromePercent}%, transparent)`,
    panelBg: `color-mix(in srgb, var(--vscode-panel-background, var(--vscode-editor-background, #1e1e1e)) ${darkChromePercent}%, transparent)`,
    stickyBg:
      'color-mix(in srgb, var(--vscode-editorStickyScroll-background, var(--vscode-editor-background, #1e1e1e)) 88%, transparent)',
    borderColor:
      'color-mix(in srgb, var(--vscode-widget-border, rgba(255, 255, 255, 0.28)) 65%, rgba(255, 255, 255, 0.16))',
    shadowColor: 'rgba(18, 22, 28, 0.55)',
    submenuBg: `color-mix(in srgb, var(--vscode-menu-background, #241b2f) ${darkSubmenuPercent}%, transparent)`,
    overlayBg: darkOverlay,
    dialogBackdropBg: darkOverlay,
    textGlow: 'var(--vscode-editorLineNumber-activeForeground, #ffffff)',
    textShadowActive:
      '0 0 6px color-mix(in srgb, var(--teriri-text-glow) 45%, transparent)',
  };

  const lightSurfacePercent = Math.round(
    Math.min(0.92, Math.max(visual.opacity, 0.45)) * 100,
  );
  const lightInputPercent = Math.round(
    Math.min(0.92, Math.max(0.72, visual.opacity + 0.55)) * 100,
  );
  const lightChromePercent = Math.round(
    Math.min(0.92, Math.max(0.75, visual.opacity + 0.6)) * 100,
  );
  const lightSubmenuPercent = Math.round(
    Math.min(0.96, Math.max(0.82, visual.opacity + 0.65)) * 100,
  );
  const lightBrightness = Math.min(visual.brightness, 105);
  const lightOverlay = 'rgba(15, 23, 42, 0.12)';
  const lightTokens: ThemeTokenSet = {
    cursorColor: lightCursorColor,
    cursorRainbowOutline: '#006d77',
    cursorRainbowAccent: '#9d174d',
    cursorRainbowGlow: 'rgba(0, 109, 119, 0.45)',
    surfaceBg: `color-mix(in srgb, var(--vscode-editorWidget-background, #f8fafc) ${lightSurfacePercent}%, transparent)`,
    inputBg: `color-mix(in srgb, var(--vscode-input-background, #ffffff) ${lightInputPercent}%, transparent)`,
    chromeBg: `color-mix(in srgb, var(--vscode-sideBar-background, var(--vscode-editor-background, #f3f4f6)) ${lightChromePercent}%, transparent)`,
    statusBarBg: `color-mix(in srgb, var(--vscode-statusBar-background, var(--vscode-sideBar-background, #f3f4f6)) ${lightChromePercent}%, transparent)`,
    statusBarDebuggingBg: `color-mix(in srgb, var(--vscode-statusBar-debuggingBackground, #cc6633) ${lightChromePercent}%, transparent)`,
    statusBarNoFolderBg: `color-mix(in srgb, var(--vscode-statusBar-noFolderBackground, #68217a) ${lightChromePercent}%, transparent)`,
    activityBarBg: `color-mix(in srgb, var(--vscode-activityBar-background, var(--vscode-sideBar-background, #f3f4f6)) ${lightChromePercent}%, transparent)`,
    titleBarBg: `color-mix(in srgb, var(--vscode-titleBar-activeBackground, var(--vscode-sideBar-background, #f3f4f6)) ${lightChromePercent}%, transparent)`,
    titleBarInactiveBg: `color-mix(in srgb, var(--vscode-titleBar-inactiveBackground, var(--vscode-titleBar-activeBackground, var(--vscode-sideBar-background, #f3f4f6))) ${lightChromePercent}%, transparent)`,
    panelBg: `color-mix(in srgb, var(--vscode-panel-background, var(--vscode-editor-background, #f3f4f6)) ${lightChromePercent}%, transparent)`,
    stickyBg:
      'color-mix(in srgb, var(--vscode-editorStickyScroll-background, var(--vscode-editor-background, #ffffff)) 92%, transparent)',
    borderColor:
      'color-mix(in srgb, var(--vscode-widget-border, rgba(15, 23, 42, 0.22)) 70%, rgba(15, 23, 42, 0.14))',
    shadowColor: 'rgba(15, 23, 42, 0.18)',
    submenuBg: `color-mix(in srgb, var(--vscode-menu-background, #f8fafc) ${lightSubmenuPercent}%, transparent)`,
    overlayBg: lightOverlay,
    dialogBackdropBg: lightOverlay,
    textGlow: 'var(--vscode-editorLineNumber-activeForeground, #1e293b)',
    textShadowActive: 'none',
  };

  const hcBlackTokens: ThemeTokenSet = {
    cursorRainbowOutline: '#00e5ff',
    cursorRainbowAccent: '#ff00ff',
    cursorRainbowGlow: 'transparent',
    surfaceBg: 'var(--vscode-editorWidget-background, #000000)',
    inputBg: 'var(--vscode-input-background, #000000)',
    chromeBg: 'var(--vscode-sideBar-background, #000000)',
    statusBarBg: 'var(--vscode-statusBar-background, #000000)',
    statusBarDebuggingBg:
      'var(--vscode-statusBar-debuggingBackground, var(--vscode-statusBar-background, #000000))',
    statusBarNoFolderBg:
      'var(--vscode-statusBar-noFolderBackground, var(--vscode-statusBar-background, #000000))',
    activityBarBg: 'var(--vscode-activityBar-background, #000000)',
    titleBarBg: 'var(--vscode-titleBar-activeBackground, #000000)',
    titleBarInactiveBg:
      'var(--vscode-titleBar-inactiveBackground, var(--vscode-titleBar-activeBackground, #000000))',
    panelBg: 'var(--vscode-panel-background, #000000)',
    stickyBg: 'var(--vscode-editorStickyScroll-background, #000000)',
    borderColor: 'var(--vscode-contrastBorder, #6fc3df)',
    shadowColor: 'transparent',
    submenuBg: 'var(--vscode-menu-background, #000000)',
    overlayBg: 'transparent',
    dialogBackdropBg: 'rgba(0, 0, 0, 0.6)',
    textGlow: 'var(--vscode-editorLineNumber-activeForeground, #ffffff)',
    textShadowActive: 'none',
  };

  const hcLightTokens: ThemeTokenSet = {
    cursorRainbowOutline: '#006d77',
    cursorRainbowAccent: '#9d174d',
    cursorRainbowGlow: 'transparent',
    surfaceBg: 'var(--vscode-editorWidget-background, #ffffff)',
    inputBg: 'var(--vscode-input-background, #ffffff)',
    chromeBg: 'var(--vscode-sideBar-background, #ffffff)',
    statusBarBg: 'var(--vscode-statusBar-background, #ffffff)',
    statusBarDebuggingBg:
      'var(--vscode-statusBar-debuggingBackground, var(--vscode-statusBar-background, #ffffff))',
    statusBarNoFolderBg:
      'var(--vscode-statusBar-noFolderBackground, var(--vscode-statusBar-background, #ffffff))',
    activityBarBg: 'var(--vscode-activityBar-background, #ffffff)',
    titleBarBg: 'var(--vscode-titleBar-activeBackground, #ffffff)',
    titleBarInactiveBg:
      'var(--vscode-titleBar-inactiveBackground, var(--vscode-titleBar-activeBackground, #ffffff))',
    panelBg: 'var(--vscode-panel-background, #ffffff)',
    stickyBg: 'var(--vscode-editorStickyScroll-background, #ffffff)',
    borderColor: 'var(--vscode-contrastBorder, #0f4a85)',
    shadowColor: 'transparent',
    submenuBg: 'var(--vscode-menu-background, #ffffff)',
    overlayBg: 'transparent',
    dialogBackdropBg: 'rgba(0, 0, 0, 0.4)',
    textGlow: 'var(--vscode-editorLineNumber-activeForeground, #000000)',
    textShadowActive: 'none',
  };

  const useLightDefault =
    theme.mode === 'light' ||
    (theme.mode === 'auto' && detectedColorTheme === 'light');
  const effectiveDefaultBrightness = useLightDefault
    ? lightBrightness
    : visual.brightness;
  const defaultTokens = useLightDefault ? lightTokens : darkTokens;

  const defaultBackdropLines = buildBackdropLines(
    visual.blur,
    blurSoft,
    blurStrong,
    effectiveDefaultBrightness,
    visual.saturate,
  );
  const overlayCompositeLines: string[] = [
    '  --teriri-overlay-border: 1px solid var(--teriri-border-color);',
    '  --teriri-overlay-shadow-elevated: 0 8px 28px var(--teriri-shadow-color);',
    '  --teriri-overlay-shadow-subtle: 0 4px 16px var(--teriri-shadow-color);',
  ];
  const compositeVariableLines: string[] = [
    ...defaultBackdropLines,
    ...overlayCompositeLines,
  ];

  const lines: string[] = [
    '/* === 全局 CSS 变量（由 Teriri Custom Style 自动生成） === */',
    ':root {',
    '  /* 公共扩展令牌：供外部 customCss 片段引用，内部模块优先消费语义化档位令牌 */',
    `  --teriri-blur: ${visual.blur}px;`,
    `  --teriri-opacity: ${visual.opacity};`,
    `  --teriri-blur-soft: ${blurSoft}px;`,
    `  --teriri-blur-strong: ${blurStrong}px;`,
    `  --teriri-brightness: ${effectiveDefaultBrightness}%;`,
    `  --teriri-saturate: ${visual.saturate}%;`,
    ...defaultBackdropLines,
    '  --teriri-space-xs: 4px;',
    '  --teriri-space-sm: 6px;',
    '  --teriri-space-md: 8px;',
    '  --teriri-overlay-padding-compact: var(--teriri-space-xs) var(--teriri-space-sm);',
    '  --teriri-overlay-padding: var(--teriri-space-sm) var(--teriri-space-md);',
    `  --teriri-radius: ${visual.borderRadius}px;`,
    `  --teriri-radius-sm: ${radiusSm}px;`,
    `  --teriri-list-radius: ${visual.listRowBorderRadius}px;`,
    `  --teriri-panel-radius: ${panelRadius}px;`,
    '  --teriri-overlay-radius: var(--teriri-radius);',
    ...overlayCompositeLines,
    `  --teriri-duration-base: ${durationBase}ms;`,
    `  --teriri-duration-fast: ${durationFast}ms;`,
    `  --teriri-duration-quick: ${durationQuick}ms;`,
    `  --teriri-duration-slow: ${durationSlow}ms;`,
    `  --teriri-easing: ${easing};`,
    ...renderThemeTokenLines(defaultTokens, modules),
    '}',
    '',
    '/* 在 .monaco-workbench 作用域同步重声明复合变量，确保切换主题类时同元素实时重算 */',
    '.monaco-workbench {',
    ...compositeVariableLines,
    '}',
  ];

  if (theme.mode === 'auto') {
    const lightBackdropLines = buildBackdropLines(
      visual.blur,
      blurSoft,
      blurStrong,
      lightBrightness,
      visual.saturate,
    );
    const darkBackdropLines = buildBackdropLines(
      visual.blur,
      blurSoft,
      blurStrong,
      visual.brightness,
      visual.saturate,
    );
    const lightBackdropChanged =
      lightBackdropLines.join('\n') !== defaultBackdropLines.join('\n');
    const darkBackdropChanged =
      darkBackdropLines.join('\n') !== defaultBackdropLines.join('\n');

    lines.push(
      '',
      '/* 自动深浅色主题适配（收窄至 .vs / .vs-dark，避免与高对比度防护块双重覆写） */',
      '.monaco-workbench.vs {',
      `  --teriri-brightness: ${lightBrightness}%;`,
      ...(lightBackdropChanged ? lightBackdropLines.slice(0, 3) : []),
      ...renderThemeTokenLines(lightTokens, modules),
      '}',
      '.monaco-workbench.vs-dark {',
      `  --teriri-brightness: ${visual.brightness}%;`,
      ...(darkBackdropChanged ? darkBackdropLines.slice(0, 3) : []),
      ...renderThemeTokenLines(darkTokens, modules),
      '}',
    );
  }

  // 在 auto / dark / light 三种模式下均同时输出高对比度双向无障碍防护
  lines.push(
    '',
    '/* 高对比度主题双向无障碍防护（不透明原生背景，关闭模糊、阴影与文字发光） */',
    ...renderHighContrastBlock('.monaco-workbench.hc-black', hcBlackTokens, modules),
    ...renderHighContrastBlock('.monaco-workbench.hc-light', hcLightTokens, modules),
  );

  return lines.join('\n');
}
