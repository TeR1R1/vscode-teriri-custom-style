import { DEFAULT_CONFIG, EASING_CURVES } from '../../config/defaults';
import { TeririStyleConfig } from '../../types';
import { sanitizeCssColor } from '../sanitizer';

/** 计算按倍率缩放后的毫秒值（保留整数毫秒） */
export function scaleDuration(baseMs: number, scale: number): number {
  return Math.max(10, Math.round(baseMs * scale));
}

/**
 * 生成全局 CSS 自定义属性与深浅色主题自适应变量块。
 */
export function buildCssVariables(
  config: TeririStyleConfig,
  detectedColorTheme?: 'dark' | 'light',
): string {
  const { visual, motion, theme } = config;
  const durationBase = scaleDuration(motion.baseDuration, motion.durationScale);
  const durationFast = scaleDuration(
    Math.round(motion.baseDuration * 0.67),
    motion.durationScale,
  );
  const durationQuick = scaleDuration(
    Math.round(motion.baseDuration * 0.33),
    motion.durationScale,
  );
  const durationSlow = scaleDuration(
    Math.round(motion.baseDuration * 1.67),
    motion.durationScale,
  );
  const easing = EASING_CURVES[motion.easing];

  const blurStrong = Math.min(48, Math.round(visual.blur * 1.5));
  const blurSoft = Math.max(0, Math.round(visual.blur * 0.7));
  const radiusSm =
    visual.borderRadius > 0
      ? Math.max(4, Math.round(visual.borderRadius * 0.67))
      : 0;
  const panelRadius = Math.min(28, Math.round(visual.borderRadius * 1.5));

  const darkSurfacePercent = Math.round(visual.opacity * 100);
  const darkChromePercent = Math.round(
    Math.min(0.88, Math.max(0.62, visual.opacity + 0.55)) * 100,
  );
  const darkSubmenuPercent = Math.round(
    Math.min(0.96, Math.max(0.75, visual.opacity + 0.65)) * 100,
  );
  const darkSurface = `color-mix(in srgb, var(--vscode-editorWidget-background, #282c34) ${darkSurfacePercent}%, transparent)`;
  const darkChromeBg = `color-mix(in srgb, var(--vscode-sideBar-background, var(--vscode-editor-background, #1e1e1e)) ${darkChromePercent}%, transparent)`;
  const darkStatusBarBg = `color-mix(in srgb, var(--vscode-statusBar-background, var(--vscode-sideBar-background, #1e1e1e)) ${darkChromePercent}%, transparent)`;
  const darkStatusBarDebuggingBg = `color-mix(in srgb, var(--vscode-statusBar-debuggingBackground, #cc6633) ${darkChromePercent}%, transparent)`;
  const darkStatusBarNoFolderBg = `color-mix(in srgb, var(--vscode-statusBar-noFolderBackground, #68217a) ${darkChromePercent}%, transparent)`;
  const darkActivityBarBg = `color-mix(in srgb, var(--vscode-activityBar-background, var(--vscode-sideBar-background, #1e1e1e)) ${darkChromePercent}%, transparent)`;
  const darkTitleBarBg = `color-mix(in srgb, var(--vscode-titleBar-activeBackground, var(--vscode-sideBar-background, #1e1e1e)) ${darkChromePercent}%, transparent)`;
  const darkPanelBg = `color-mix(in srgb, var(--vscode-panel-background, var(--vscode-editor-background, #1e1e1e)) ${darkChromePercent}%, transparent)`;
  const darkStickyBg =
    'color-mix(in srgb, var(--vscode-editorStickyScroll-background, var(--vscode-editor-background, #1e1e1e)) 88%, transparent)';
  const darkBorder =
    'color-mix(in srgb, var(--vscode-widget-border, rgba(255, 255, 255, 0.28)) 65%, rgba(255, 255, 255, 0.16))';
  const darkShadow = 'rgba(18, 22, 28, 0.55)';
  const darkSubmenuBg = `color-mix(in srgb, var(--vscode-menu-background, #241b2f) ${darkSubmenuPercent}%, transparent)`;
  const darkOverlay = 'rgba(0, 0, 0, 0.28)';
  const darkTextGlow = 'var(--vscode-editorLineNumber-activeForeground, #ffffff)';
  const darkTextShadowActive =
    '0 0 6px color-mix(in srgb, var(--teriri-text-glow) 45%, transparent)';

  const lightSurfacePercent = Math.round(
    Math.min(0.92, Math.max(visual.opacity, 0.45)) * 100,
  );
  const lightChromePercent = Math.round(
    Math.min(0.92, Math.max(0.75, visual.opacity + 0.6)) * 100,
  );
  const lightSubmenuPercent = Math.round(
    Math.min(0.96, Math.max(0.82, visual.opacity + 0.65)) * 100,
  );
  const lightSurface = `color-mix(in srgb, var(--vscode-editorWidget-background, #f8fafc) ${lightSurfacePercent}%, transparent)`;
  const lightChromeBg = `color-mix(in srgb, var(--vscode-sideBar-background, var(--vscode-editor-background, #f3f4f6)) ${lightChromePercent}%, transparent)`;
  const lightStatusBarBg = `color-mix(in srgb, var(--vscode-statusBar-background, var(--vscode-sideBar-background, #f3f4f6)) ${lightChromePercent}%, transparent)`;
  const lightStatusBarDebuggingBg = `color-mix(in srgb, var(--vscode-statusBar-debuggingBackground, #cc6633) ${lightChromePercent}%, transparent)`;
  const lightStatusBarNoFolderBg = `color-mix(in srgb, var(--vscode-statusBar-noFolderBackground, #68217a) ${lightChromePercent}%, transparent)`;
  const lightActivityBarBg = `color-mix(in srgb, var(--vscode-activityBar-background, var(--vscode-sideBar-background, #f3f4f6)) ${lightChromePercent}%, transparent)`;
  const lightTitleBarBg = `color-mix(in srgb, var(--vscode-titleBar-activeBackground, var(--vscode-sideBar-background, #f3f4f6)) ${lightChromePercent}%, transparent)`;
  const lightPanelBg = `color-mix(in srgb, var(--vscode-panel-background, var(--vscode-editor-background, #f3f4f6)) ${lightChromePercent}%, transparent)`;
  const lightStickyBg =
    'color-mix(in srgb, var(--vscode-editorStickyScroll-background, var(--vscode-editor-background, #ffffff)) 92%, transparent)';
  const lightBorder =
    'color-mix(in srgb, var(--vscode-widget-border, rgba(15, 23, 42, 0.22)) 70%, rgba(15, 23, 42, 0.14))';
  const lightShadow = 'rgba(15, 23, 42, 0.18)';
  const lightSubmenuBg = `color-mix(in srgb, var(--vscode-menu-background, #f8fafc) ${lightSubmenuPercent}%, transparent)`;
  const lightOverlay = 'rgba(15, 23, 42, 0.12)';
  const lightTextGlow = 'var(--vscode-editorLineNumber-activeForeground, #1e293b)';
  const lightTextShadowActive = 'none';
  const lightBrightness = Math.min(visual.brightness, 105);

  const hcBlackSurface = 'var(--vscode-editorWidget-background, #000000)';
  const hcBlackChromeBg = 'var(--vscode-sideBar-background, #000000)';
  const hcBlackStatusBarBg = 'var(--vscode-statusBar-background, #000000)';
  const hcBlackStatusBarDebuggingBg =
    'var(--vscode-statusBar-debuggingBackground, var(--vscode-statusBar-background, #000000))';
  const hcBlackStatusBarNoFolderBg =
    'var(--vscode-statusBar-noFolderBackground, var(--vscode-statusBar-background, #000000))';
  const hcBlackActivityBarBg = 'var(--vscode-activityBar-background, #000000)';
  const hcBlackTitleBarBg = 'var(--vscode-titleBar-activeBackground, #000000)';
  const hcBlackPanelBg = 'var(--vscode-panel-background, #000000)';
  const hcBlackStickyBg = 'var(--vscode-editorStickyScroll-background, #000000)';
  const hcBlackSubmenuBg = 'var(--vscode-menu-background, #000000)';
  const hcBlackBorder = 'var(--vscode-contrastBorder, #6fc3df)';

  const hcLightSurface = 'var(--vscode-editorWidget-background, #ffffff)';
  const hcLightChromeBg = 'var(--vscode-sideBar-background, #ffffff)';
  const hcLightStatusBarBg = 'var(--vscode-statusBar-background, #ffffff)';
  const hcLightStatusBarDebuggingBg =
    'var(--vscode-statusBar-debuggingBackground, var(--vscode-statusBar-background, #ffffff))';
  const hcLightStatusBarNoFolderBg =
    'var(--vscode-statusBar-noFolderBackground, var(--vscode-statusBar-background, #ffffff))';
  const hcLightActivityBarBg = 'var(--vscode-activityBar-background, #ffffff)';
  const hcLightTitleBarBg = 'var(--vscode-titleBar-activeBackground, #ffffff)';
  const hcLightPanelBg = 'var(--vscode-panel-background, #ffffff)';
  const hcLightStickyBg = 'var(--vscode-editorStickyScroll-background, #ffffff)';
  const hcLightSubmenuBg = 'var(--vscode-menu-background, #ffffff)';
  const hcLightBorder = 'var(--vscode-contrastBorder, #0f4a85)';

  const useLightDefault =
    theme.mode === 'light' ||
    (theme.mode === 'auto' && detectedColorTheme === 'light');
  const effectiveDefaultBrightness = useLightDefault
    ? lightBrightness
    : visual.brightness;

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

  const compositeVariableLines: string[] = [
    '  --teriri-backdrop: blur(var(--teriri-blur)) brightness(var(--teriri-brightness)) saturate(var(--teriri-saturate));',
    '  --teriri-backdrop-soft: blur(var(--teriri-blur-soft)) brightness(var(--teriri-brightness)) saturate(var(--teriri-saturate));',
    '  --teriri-backdrop-strong: blur(var(--teriri-blur-strong)) brightness(var(--teriri-brightness)) saturate(var(--teriri-saturate));',
    '  --teriri-backdrop-elevated: var(--teriri-backdrop-strong);',
    '  --teriri-backdrop-subtle: var(--teriri-backdrop-soft);',
    '  --teriri-overlay-border: 1px solid var(--teriri-border-color);',
    '  --teriri-overlay-shadow-elevated: 0 8px 28px var(--teriri-shadow-color);',
    '  --teriri-overlay-shadow-subtle: 0 4px 16px var(--teriri-shadow-color);',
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
    ...compositeVariableLines.slice(0, 5),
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
    ...compositeVariableLines.slice(5),
    `  --teriri-duration-base: ${durationBase}ms;`,
    `  --teriri-duration-fast: ${durationFast}ms;`,
    `  --teriri-duration-quick: ${durationQuick}ms;`,
    `  --teriri-duration-slow: ${durationSlow}ms;`,
    `  --teriri-easing: ${easing};`,
    `  --teriri-cursor-color: ${useLightDefault ? lightCursorColor : darkCursorColor};`,
    `  --teriri-surface-bg: ${useLightDefault ? lightSurface : darkSurface};`,
    `  --teriri-chrome-bg: ${useLightDefault ? lightChromeBg : darkChromeBg};`,
    `  --teriri-statusbar-bg: ${useLightDefault ? lightStatusBarBg : darkStatusBarBg};`,
    `  --teriri-statusbar-debugging-bg: ${useLightDefault ? lightStatusBarDebuggingBg : darkStatusBarDebuggingBg};`,
    `  --teriri-statusbar-nofolder-bg: ${useLightDefault ? lightStatusBarNoFolderBg : darkStatusBarNoFolderBg};`,
    `  --teriri-activitybar-bg: ${useLightDefault ? lightActivityBarBg : darkActivityBarBg};`,
    `  --teriri-titlebar-bg: ${useLightDefault ? lightTitleBarBg : darkTitleBarBg};`,
    `  --teriri-panel-bg: ${useLightDefault ? lightPanelBg : darkPanelBg};`,
    `  --teriri-sticky-bg: ${useLightDefault ? lightStickyBg : darkStickyBg};`,
    `  --teriri-border-color: ${useLightDefault ? lightBorder : darkBorder};`,
    `  --teriri-shadow-color: ${useLightDefault ? lightShadow : darkShadow};`,
    `  --teriri-submenu-bg: ${useLightDefault ? lightSubmenuBg : darkSubmenuBg};`,
    `  --teriri-overlay-bg: ${useLightDefault ? lightOverlay : darkOverlay};`,
    `  --teriri-text-glow: ${useLightDefault ? lightTextGlow : darkTextGlow};`,
    `  --teriri-text-shadow-active: ${useLightDefault ? lightTextShadowActive : darkTextShadowActive};`,
    '}',
    '',
    '/* 在 .monaco-workbench 作用域同步重声明复合变量，确保切换主题类时同元素实时重算 */',
    '.monaco-workbench {',
    ...compositeVariableLines,
    '}',
  ];

  if (theme.mode === 'auto') {
    lines.push(
      '',
      '/* 自动深浅色主题适配 */',
      '.monaco-workbench.vs, .monaco-workbench.hc-light {',
      `  --teriri-brightness: ${lightBrightness}%;`,
      `  --teriri-cursor-color: ${lightCursorColor};`,
      `  --teriri-surface-bg: ${lightSurface};`,
      `  --teriri-chrome-bg: ${lightChromeBg};`,
      `  --teriri-statusbar-bg: ${lightStatusBarBg};`,
      `  --teriri-statusbar-debugging-bg: ${lightStatusBarDebuggingBg};`,
      `  --teriri-statusbar-nofolder-bg: ${lightStatusBarNoFolderBg};`,
      `  --teriri-activitybar-bg: ${lightActivityBarBg};`,
      `  --teriri-titlebar-bg: ${lightTitleBarBg};`,
      `  --teriri-panel-bg: ${lightPanelBg};`,
      `  --teriri-sticky-bg: ${lightStickyBg};`,
      `  --teriri-border-color: ${lightBorder};`,
      `  --teriri-shadow-color: ${lightShadow};`,
      `  --teriri-submenu-bg: ${lightSubmenuBg};`,
      `  --teriri-overlay-bg: ${lightOverlay};`,
      `  --teriri-text-glow: ${lightTextGlow};`,
      `  --teriri-text-shadow-active: ${lightTextShadowActive};`,
      '}',
      '.monaco-workbench.vs-dark, .monaco-workbench.hc-black {',
      `  --teriri-brightness: ${visual.brightness}%;`,
      `  --teriri-cursor-color: ${darkCursorColor};`,
      `  --teriri-surface-bg: ${darkSurface};`,
      `  --teriri-chrome-bg: ${darkChromeBg};`,
      `  --teriri-statusbar-bg: ${darkStatusBarBg};`,
      `  --teriri-statusbar-debugging-bg: ${darkStatusBarDebuggingBg};`,
      `  --teriri-statusbar-nofolder-bg: ${darkStatusBarNoFolderBg};`,
      `  --teriri-activitybar-bg: ${darkActivityBarBg};`,
      `  --teriri-titlebar-bg: ${darkTitleBarBg};`,
      `  --teriri-panel-bg: ${darkPanelBg};`,
      `  --teriri-sticky-bg: ${darkStickyBg};`,
      `  --teriri-border-color: ${darkBorder};`,
      `  --teriri-shadow-color: ${darkShadow};`,
      `  --teriri-submenu-bg: ${darkSubmenuBg};`,
      `  --teriri-overlay-bg: ${darkOverlay};`,
      `  --teriri-text-glow: ${darkTextGlow};`,
      `  --teriri-text-shadow-active: ${darkTextShadowActive};`,
      '}',
    );
  }

  // 在 auto / dark / light 三种模式下均同时输出高对比度双向无障碍防护
  lines.push(
    '',
    '/* 高对比度主题双向无障碍防护（不透明原生背景，关闭模糊、阴影与文字发光） */',
    '.monaco-workbench.hc-black {',
    '  --teriri-blur: 0px;',
    '  --teriri-blur-soft: 0px;',
    '  --teriri-blur-strong: 0px;',
    '  --teriri-brightness: 100%;',
    '  --teriri-saturate: 100%;',
    `  --teriri-surface-bg: ${hcBlackSurface};`,
    `  --teriri-chrome-bg: ${hcBlackChromeBg};`,
    `  --teriri-statusbar-bg: ${hcBlackStatusBarBg};`,
    `  --teriri-statusbar-debugging-bg: ${hcBlackStatusBarDebuggingBg};`,
    `  --teriri-statusbar-nofolder-bg: ${hcBlackStatusBarNoFolderBg};`,
    `  --teriri-activitybar-bg: ${hcBlackActivityBarBg};`,
    `  --teriri-titlebar-bg: ${hcBlackTitleBarBg};`,
    `  --teriri-panel-bg: ${hcBlackPanelBg};`,
    `  --teriri-sticky-bg: ${hcBlackStickyBg};`,
    `  --teriri-submenu-bg: ${hcBlackSubmenuBg};`,
    `  --teriri-border-color: ${hcBlackBorder};`,
    '  --teriri-shadow-color: transparent;',
    '  --teriri-overlay-bg: transparent;',
    '  --teriri-text-glow: var(--vscode-editorLineNumber-activeForeground, #ffffff);',
    '  --teriri-backdrop: none;',
    '  --teriri-backdrop-soft: none;',
    '  --teriri-backdrop-strong: none;',
    '  --teriri-backdrop-elevated: none;',
    '  --teriri-backdrop-subtle: none;',
    '  --teriri-overlay-border: 1px solid var(--teriri-border-color);',
    '  --teriri-overlay-shadow-elevated: none;',
    '  --teriri-overlay-shadow-subtle: none;',
    '  --teriri-text-shadow-active: none;',
    '}',
    '.monaco-workbench.hc-light {',
    '  --teriri-blur: 0px;',
    '  --teriri-blur-soft: 0px;',
    '  --teriri-blur-strong: 0px;',
    '  --teriri-brightness: 100%;',
    '  --teriri-saturate: 100%;',
    `  --teriri-surface-bg: ${hcLightSurface};`,
    `  --teriri-chrome-bg: ${hcLightChromeBg};`,
    `  --teriri-statusbar-bg: ${hcLightStatusBarBg};`,
    `  --teriri-statusbar-debugging-bg: ${hcLightStatusBarDebuggingBg};`,
    `  --teriri-statusbar-nofolder-bg: ${hcLightStatusBarNoFolderBg};`,
    `  --teriri-activitybar-bg: ${hcLightActivityBarBg};`,
    `  --teriri-titlebar-bg: ${hcLightTitleBarBg};`,
    `  --teriri-panel-bg: ${hcLightPanelBg};`,
    `  --teriri-sticky-bg: ${hcLightStickyBg};`,
    `  --teriri-submenu-bg: ${hcLightSubmenuBg};`,
    `  --teriri-border-color: ${hcLightBorder};`,
    '  --teriri-shadow-color: transparent;',
    '  --teriri-overlay-bg: transparent;',
    '  --teriri-text-glow: var(--vscode-editorLineNumber-activeForeground, #000000);',
    '  --teriri-backdrop: none;',
    '  --teriri-backdrop-soft: none;',
    '  --teriri-backdrop-strong: none;',
    '  --teriri-backdrop-elevated: none;',
    '  --teriri-backdrop-subtle: none;',
    '  --teriri-overlay-border: 1px solid var(--teriri-border-color);',
    '  --teriri-overlay-shadow-elevated: none;',
    '  --teriri-overlay-shadow-subtle: none;',
    '  --teriri-text-shadow-active: none;',
    '}',
  );

  return lines.join('\n');
}
