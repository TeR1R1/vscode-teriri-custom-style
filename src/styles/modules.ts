import { TeririStyleConfig } from '../types';
import { EASING_CURVES } from '../config/defaults';
import {
  loadLegacyActiveStyleAsset,
  loadLegacyListActiveAnimationAsset,
  loadLegacyScrollingAnimationAsset,
  loadLegacyTabAnimationAsset,
  loadLegacyWindowTransitionAsset,
} from './legacyAssets';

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
  const durationFast = scaleDuration(Math.round(motion.baseDuration * 0.67), motion.durationScale);
  const durationQuick = scaleDuration(Math.round(motion.baseDuration * 0.33), motion.durationScale);
  const durationSlow = scaleDuration(Math.round(motion.baseDuration * 1.67), motion.durationScale);
  const easing = EASING_CURVES[motion.easing];

  const blurStrong = Math.min(48, Math.round(visual.blur * 1.5));
  const blurSoft = Math.max(0, Math.round(visual.blur * 0.7));
  const panelRadius = Math.min(28, Math.round(visual.borderRadius * 1.5));

  const darkSurface = `rgba(40, 44, 52, ${visual.opacity})`;
  const darkBorder = 'rgba(255, 255, 255, 0.16)';
  const darkShadow = 'rgba(18, 22, 28, 0.55)';
  const darkSubmenuBg = `rgba(36, 27, 47, ${Math.min(0.96, Math.max(0.75, visual.opacity + 0.65))})`;
  const darkOverlay = 'rgba(0, 0, 0, 0.12)';
  const darkTextGlow = '#ffffff';

  const lightSurface = `rgba(248, 250, 252, ${Math.min(0.92, Math.max(visual.opacity, 0.45))})`;
  const lightBorder = 'rgba(15, 23, 42, 0.14)';
  const lightShadow = 'rgba(15, 23, 42, 0.18)';
  const lightSubmenuBg = `rgba(248, 250, 252, ${Math.min(0.96, Math.max(0.82, visual.opacity + 0.65))})`;
  const lightOverlay = 'rgba(255, 255, 255, 0.25)';
  const lightTextGlow = '#1e293b';

  const useLightDefault =
    theme.mode === 'light' || (theme.mode === 'auto' && detectedColorTheme === 'light');

  const lines: string[] = [
    '/* === 全局 CSS 变量（由 Teriri Custom Style 自动生成） === */',
    ':root {',
    `  --teriri-blur: ${visual.blur}px;`,
    `  --teriri-blur-soft: ${blurSoft}px;`,
    `  --teriri-blur-strong: ${blurStrong}px;`,
    `  --teriri-opacity: ${visual.opacity};`,
    `  --teriri-brightness: ${visual.brightness}%;`,
    `  --teriri-saturate: ${visual.saturate}%;`,
    `  --teriri-backdrop: blur(var(--teriri-blur)) brightness(var(--teriri-brightness)) saturate(var(--teriri-saturate));`,
    `  --teriri-backdrop-soft: blur(var(--teriri-blur-soft)) brightness(var(--teriri-brightness)) saturate(var(--teriri-saturate));`,
    `  --teriri-backdrop-strong: blur(var(--teriri-blur-strong)) brightness(var(--teriri-brightness)) saturate(var(--teriri-saturate));`,
    `  --teriri-radius: ${visual.borderRadius}px;`,
    `  --teriri-list-radius: ${visual.listRowBorderRadius}px;`,
    `  --teriri-panel-radius: ${panelRadius}px;`,
    `  --teriri-duration-base: ${durationBase}ms;`,
    `  --teriri-duration-fast: ${durationFast}ms;`,
    `  --teriri-duration-quick: ${durationQuick}ms;`,
    `  --teriri-duration-slow: ${durationSlow}ms;`,
    `  --teriri-easing: ${easing};`,
    `  --teriri-surface-bg: ${useLightDefault ? lightSurface : darkSurface};`,
    `  --teriri-border-color: ${useLightDefault ? lightBorder : darkBorder};`,
    `  --teriri-shadow-color: ${useLightDefault ? lightShadow : darkShadow};`,
    `  --teriri-submenu-bg: ${useLightDefault ? lightSubmenuBg : darkSubmenuBg};`,
    `  --teriri-overlay-bg: ${useLightDefault ? lightOverlay : darkOverlay};`,
    `  --teriri-text-glow: ${useLightDefault ? lightTextGlow : darkTextGlow};`,
    '}',
  ];

  if (theme.mode === 'auto') {
    lines.push(
      '',
      '/* 自动深浅色主题适配 */',
      '.monaco-workbench.vs, .monaco-workbench.hc-light {',
      `  --teriri-surface-bg: ${lightSurface};`,
      `  --teriri-border-color: ${lightBorder};`,
      `  --teriri-shadow-color: ${lightShadow};`,
      `  --teriri-submenu-bg: ${lightSubmenuBg};`,
      `  --teriri-overlay-bg: ${lightOverlay};`,
      `  --teriri-text-glow: ${lightTextGlow};`,
      '}',
      '.monaco-workbench.vs-dark, .monaco-workbench.hc-black {',
      `  --teriri-surface-bg: ${darkSurface};`,
      `  --teriri-border-color: ${darkBorder};`,
      `  --teriri-shadow-color: ${darkShadow};`,
      `  --teriri-submenu-bg: ${darkSubmenuBg};`,
      `  --teriri-overlay-bg: ${darkOverlay};`,
      `  --teriri-text-glow: ${darkTextGlow};`,
      '}',
    );
  }

  return lines.join('\n');
}

/** 模块：毛玻璃与基础透明支撑 */
export function buildGlassmorphismModule(
  config: TeririStyleConfig,
  assetsRoot: string,
): string {
  const activeStyleAsset = loadLegacyActiveStyleAsset(assetsRoot);
  const parts: string[] = [
    '/* === 模块：毛玻璃与透明背景基础支持 === */',
    '.monaco-workbench {',
    '  background-color: var(--vscode-editor-background);',
    '}',
    '.monaco-list-row {',
    '  border-radius: var(--teriri-list-radius) !important;',
    '}',
    '.title.tabs.show-file-icons,',
    '.tabs-and-actions-container,',
    '.monaco-scrollable-element,',
    '.context-view {',
    '  background-color: transparent !important;',
    '  border-radius: calc(var(--teriri-radius) * 0.67);',
    '}',
    '.part.panel.basepanel.bottom.pane-composite-part .composite.title.has-composite-bar {',
    '  border-top-left-radius: var(--teriri-panel-radius);',
    '  border-top-right-radius: var(--teriri-panel-radius);',
    '}',
    'div.monaco-inputbox {',
    '  background-color: transparent !important;',
    '}',
    'div.monaco-split-view2.vertical.separator-border {',
    '  --separator-border: var(--teriri-border-color);',
    '}',
  ];

  if (activeStyleAsset) {
    parts.push('', activeStyleAsset);
  }

  if (config.motion.enabled) {
    parts.push(
      '',
      '.monaco-scrollable-element {',
      '  animation: teririScrollableIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '@keyframes teririScrollableIn {',
      '  0% { opacity: 0; transform: scale(0.95); }',
      '  40% { opacity: 1; transform: scale(1.01); }',
      '  100% { opacity: 1; transform: scale(1); }',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：侧边栏与资源管理器 */
export function buildSidebarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：侧边栏与资源管理器 === */',
    '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row.focused {',
    '  scale: 1 !important;',
    '  transform: none !important;',
    '  width: 97%;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.extensions-list > .monaco-list > .monaco-scrollable-element .monaco-list-row {',
      '  transition: scale var(--teriri-duration-base) var(--teriri-easing), width var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-rows[style*="height"] {',
      '  transition: height var(--teriri-duration-quick) ease-out;',
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row {',
      '  animation: teririFileTopIn var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row[style*="top"] {',
      '  transition: top var(--teriri-duration-fast) var(--teriri-easing), scale var(--teriri-duration-quick) ease;',
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row.selected {',
      '  scale: 1.02;',
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row.selected span.monaco-icon-name-container::after {',
      '  content: "🔍";',
      '  margin-left: 1em;',
      '  display: inline-block;',
      '  animation: teririFileIndicatorIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row:hover span.monaco-icon-name-container::after {',
      '  content: "👈";',
      '  margin-left: 1em;',
      '  display: inline-block;',
      '  animation: teririFileIndicatorIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      '@keyframes teririFileIndicatorIn {',
      '  0% { opacity: 0; transform: translateX(50%); }',
      '  40% { opacity: 1; transform: translateX(2%); }',
      '  100% { transform: translateX(0%); }',
      '}',
      '@keyframes teririFileTopIn {',
      '  0% { opacity: 0; transform: translateY(-40%); }',
      '  40% { opacity: 1; transform: translateY(10%); }',
      '  100% { transform: translateY(0%); }',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：编辑器区域（行号、粘性滚动、面包屑、提示灯泡、关键字高亮） */
export function buildEditorModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：编辑器区域 === */',
    'div.view-lines.monaco-mouse-cursor-text {',
    '  box-shadow: 0 0 4px 2px var(--teriri-shadow-color);',
    '}',
    'div.sticky-widget {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-strong);',
    '}',
    'div.active-line-number {',
    '  --font-color-0: var(--vscode-editorLineNumber-foreground);',
    '  --font-color-1: var(--teriri-text-glow);',
    '  color: var(--font-color-1) !important;',
    '}',
  ];

  const keywordSelector = config.typography.keywordHighlightSelector;
  if (keywordSelector) {
    parts.push(
      `${keywordSelector} {`,
      '  --font-color-0: #bbbbbb;',
      '  --font-color-1: #fede5d;',
      '  text-shadow: 0 0 4px var(--font-color-1);',
      ...(config.motion.enabled
        ? ['  animation: teririFadeLightIn var(--teriri-duration-slow) ease-in forwards;']
        : []),
      '}',
    );
  }

  if (config.motion.enabled) {
    parts.push(
      '.lightBulbWidget {',
      '  transition: top var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '.monaco-breadcrumb-item {',
      '  animation: teririBreadcrumbIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      'div.active-line-number {',
      '  animation: teririFadeLightBigIn var(--teriri-duration-slow) var(--teriri-easing) forwards;',
      '}',
      'div.sticky-widget {',
      '  animation: teririTopIn var(--teriri-duration-slow) var(--teriri-easing) forwards;',
      '}',
      '@keyframes teririBreadcrumbIn {',
      '  0% { opacity: 0; transform: translateX(-50%); }',
      '  40% { opacity: 1; transform: translateX(1%); }',
      '  100% { transform: translateX(0%); }',
      '}',
      '@keyframes teririTopIn {',
      '  0% { transform: translateY(-100%); opacity: 0; }',
      '  100% { transform: translateY(0); opacity: 1; }',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：标签页样式与动效（复用 Animate/Tabs/ 资产） */
export function buildTabsModule(
  config: TeririStyleConfig,
  assetsRoot: string,
): string {
  const parts: string[] = [
    '/* === 模块：标签页 === */',
    '.tabs-container > .tab {',
    '  border-top-left-radius: var(--teriri-list-radius);',
    '  border-top-right-radius: var(--teriri-list-radius);',
    '}',
    '.tabs-container > .tab.active {',
    '  border-bottom: 1px solid var(--tab-border-bottom-color);',
    '}',
  ];

  if (config.motion.enabled) {
    const legacyTabCss = loadLegacyTabAnimationAsset(assetsRoot, config.motion.tabStyle);
    parts.push(
      '.tabs-container > .tab:hover {',
      '  --font-color-0: var(--vscode-tab-inactiveForeground);',
      '  --font-color-1: var(--teriri-text-glow);',
      '  animation: teririFadeLightIn var(--teriri-duration-fast) forwards;',
      '}',
      '.tabs-container > .tab.active {',
      '  animation: teririTabActive var(--teriri-duration-base) var(--teriri-easing) forwards;',
      '}',
      '@keyframes teririTabActive {',
      '  0% {',
      '    scale: 1;',
      '    color: var(--vscode-tab-inactiveForeground);',
      '    text-shadow: 0 0 0 var(--vscode-tab-inactiveForeground);',
      '    box-shadow: 0 0 0 var(--tab-border-bottom-color);',
      '  }',
      '  40% { scale: 1.05; }',
      '  100% {',
      '    scale: 1;',
      '    color: var(--vscode-tab-activeForeground);',
      '    text-shadow: 0 0 1px var(--vscode-tab-activeForeground);',
      '    box-shadow: inset 0 -6px 16px -16px var(--tab-border-bottom-color);',
      '  }',
      '}',
    );

    if (legacyTabCss) {
      parts.push('', legacyTabCss);
    }
  }

  return parts.join('\n');
}

/** 模块：命令面板、代码提示框、悬停文档与查找替换弹窗 */
export function buildCommandPaletteModule(config: TeririStyleConfig): string {
  const hoverFontRule = config.typography.hoverFontFamily
    ? `  font-family: ${config.typography.hoverFontFamily};`
    : '';

  const parts: string[] = [
    '/* === 模块：命令面板与浮层弹窗 === */',
    'div.quick-input-widget {',
    '  --vscode-quickInput-background: transparent !important;',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop);',
    '  top: 20vh !important;',
    '  border-radius: var(--teriri-radius) !important;',
    '  border: 1px solid var(--teriri-border-color);',
    '  box-shadow: 0 8px 28px var(--teriri-shadow-color) !important;',
    '}',
    'div.quick-input-widget input[type="text"] {',
    '  border: none !important;',
    '}',
    'div.quick-input-widget::after {',
    '  content: "";',
    '  position: fixed;',
    '  top: -100vh;',
    '  left: -100vw;',
    '  width: 210vw;',
    '  height: 210vh;',
    '  z-index: -1;',
    '  background-color: var(--teriri-overlay-bg);',
    '  filter: blur(var(--teriri-blur-strong));',
    '}',
    'div.monaco-editor .find-widget {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-strong);',
    '  border-radius: var(--teriri-radius) !important;',
    '  border: 1px solid var(--teriri-border-color);',
    '}',
    '.overflowingContentWidgets .editor-widget.suggest-widget,',
    '.overflowingOverlayWidgets .suggest-details {',
    '  padding: 0.2rem 0.4rem !important;',
    '  border-radius: var(--teriri-radius) !important;',
    '  box-shadow: 0 0 8px 1px var(--teriri-shadow-color) !important;',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop);',
    '}',
    '.monaco-hover:not(.hidden) {',
    '  padding: 1em 2em !important;',
    ...(hoverFontRule ? [hoverFontRule] : []),
    '  border: 1px solid var(--teriri-border-color) !important;',
    '  box-shadow: 0 0 8px 2px var(--teriri-shadow-color) !important;',
    '  border-radius: var(--teriri-radius) !important;',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '  width: max-content !important;',
    '  min-width: fit-content !important;',
    '  max-height: 500px !important;',
    '  overflow-y: auto !important;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      'div.quick-input-widget {',
      '  animation: teririFadeBigIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      'div.quick-input-widget::after {',
      '  animation: teririFadeIn var(--teriri-duration-slow) ease forwards;',
      '}',
      'div.command-center {',
      '  animation: teririFadeIn var(--teriri-duration-base) ease;',
      '}',
      'div.command-center.hide {',
      '  animation: teririFadeOut var(--teriri-duration-fast) ease;',
      '}',
      'div.ibwrapper {',
      '  --font-color-0: var(--teriri-text-glow);',
      '  --font-color-1: var(--teriri-text-glow);',
      '  animation: teririFadeLightIn var(--teriri-duration-fast) ease-in;',
      '}',
      '.overflowingContentWidgets .editor-widget.suggest-widget {',
      '  transition: top var(--teriri-duration-quick) var(--teriri-easing), left var(--teriri-duration-base) var(--teriri-easing), height var(--teriri-duration-base) var(--teriri-easing);',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '.overflowingContentWidgets .monaco-hover:not(.hidden),',
      '.overflowingOverlayWidgets .suggest-details {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '.overflowingContentWidgets div[widgetid="editor.contrib.resizableContentHoverWidget"] {',
      '  transition: top var(--teriri-duration-fast) var(--teriri-easing), left var(--teriri-duration-base) var(--teriri-easing);',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：底部状态栏 */
export function buildStatusBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：底部状态栏 === */',
    'footer.part.statusbar {',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '  border-top: 1px solid var(--teriri-border-color);',
    '}',
    'footer.part.statusbar .statusbar-item > a {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? ['  transition: background-color var(--teriri-duration-fast) var(--teriri-easing), transform var(--teriri-duration-quick) var(--teriri-easing);']
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      'footer.part.statusbar .statusbar-item > a:hover {',
      '  transform: translateY(-1px);',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：左侧活动栏 */
export function buildActivityBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：左侧活动栏 === */',
    '.part.activitybar {',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '}',
    '.part.activitybar .action-item .action-label {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? ['  transition: transform var(--teriri-duration-fast) var(--teriri-easing), color var(--teriri-duration-fast) var(--teriri-easing);']
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.part.activitybar .action-item:hover .action-label {',
      '  transform: scale(1.1);',
      '}',
      '.part.activitybar .action-item.checked .action-label {',
      '  transform: scale(1.06);',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：通知中心与弹窗通知 */
export function buildNotificationsModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：通知中心 === */',
    '.notifications-center.visible,',
    '.notifications-toasts .notification-toast {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-strong);',
    '  border-radius: var(--teriri-radius) !important;',
    '  border: 1px solid var(--teriri-border-color);',
    '  box-shadow: 0 4px 16px var(--teriri-shadow-color) !important;',
    '}',
    '.notifications-center.visible div {',
    '  background-color: transparent !important;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.notifications-center.visible,',
      '.notifications-toasts .notification-toast {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：右键菜单、上下文菜单与悬浮提示框 */
export function buildMenusModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：菜单与上下文浮层 === */',
    '.context-view.monaco-component {',
    '  border-radius: var(--teriri-radius) !important;',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '  box-shadow: 0 0 8px 2px var(--teriri-shadow-color) !important;',
    '}',
    '.monaco-menu-container {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-strong);',
    '  border-radius: var(--teriri-radius) !important;',
    '  border: 1px solid var(--teriri-border-color);',
    '}',
    '.action-item .monaco-submenu {',
    '  background-color: var(--teriri-submenu-bg) !important;',
    '  border-radius: var(--teriri-radius) !important;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.monaco-menu-container {',
      '  animation: teririRightClickMenuIn var(--teriri-duration-base) var(--teriri-easing) forwards !important;',
      '}',
      '.context-view.monaco-component.bottom.left[style*="left"],',
      '.context-view.monaco-component.bottom.left[style*="top"] {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '@keyframes teririRightClickMenuIn {',
      '  0% { opacity: 0; scale: 0.9; }',
      '  40% { opacity: 0.85; scale: 1.02; }',
      '  100% { opacity: 1; scale: 1; }',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：滚动条与列表滚动/聚焦动效（复用 Animate/Scrolling 与 Animate/Active） */
export function buildScrollbarModule(
  config: TeririStyleConfig,
  assetsRoot: string,
): string {
  const parts: string[] = [
    '/* === 模块：滚动条与列表滚动/聚焦 === */',
    '.monaco-scrollable-element > .scrollbar > .slider {',
    '  border-radius: 999px !important;',
    ...(config.motion.enabled
      ? ['  transition: background-color var(--teriri-duration-fast) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);']
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    const activeAnim = loadLegacyListActiveAnimationAsset(assetsRoot);
    const scrollingAnim = loadLegacyScrollingAnimationAsset(assetsRoot);
    if (activeAnim) {
      parts.push('', activeAnim);
    }
    if (scrollingAnim) {
      parts.push('', scrollingAnim);
    }
  }

  return parts.join('\n');
}

/** 模块：窗口分割区域平滑平移过渡（复用 Animate/Misc） */
export function buildWindowTransitionModule(
  config: TeririStyleConfig,
  assetsRoot: string,
): string {
  if (!config.motion.enabled) {
    return '';
  }
  const miscCss = loadLegacyWindowTransitionAsset(assetsRoot);
  if (!miscCss) {
    return '';
  }
  return ['/* === 模块：窗口平滑平移过渡 === */', miscCss].join('\n');
}

/** 模块：光标样式与光晕 */
export function buildCursorModule(config: TeririStyleConfig): string {
  const { cursor, motion } = config;
  if (cursor.style === 'default') {
    return '';
  }

  const parts: string[] = [
    '/* === 模块：光标个性化 === */',
    'div.cursor.monaco-mouse-cursor-text {',
    `  width: ${cursor.width}px !important;`,
    '}',
  ];

  if (cursor.style === 'rainbow') {
    parts.push(
      'div.cursor {',
      ...(motion.enabled
        ? ['  animation: 25s linear infinite alternate teririRainbowCursor;']
        : []),
      '  background: linear-gradient(#ff0000, #ff7f00, #ffff00, #00ff00, #00ffff, #0000ff, #8b00ff);',
      '  background-size: 100% 1000%;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
      '@keyframes teririRainbowCursor {',
      '  0% { background-position: 0 0; }',
      '  20% { background-position: 0 200%; }',
      '  40% { background-position: 0 400%; }',
      '  60% { background-position: 0 600%; }',
      '  80% { background-position: 0 800%; }',
      '  100% { background-position: 0 1000%; }',
      '}',
    );
  } else if (cursor.style === 'solid') {
    parts.push(
      'div.cursor {',
      `  background: ${cursor.color} !important;`,
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
    );
  }

  if (cursor.glow) {
    parts.push(
      'div.cursor::after {',
      '  content: "";',
      '  position: absolute;',
      '  top: 0;',
      '  left: 0;',
      '  width: 100%;',
      '  height: 100%;',
      '  background: inherit;',
      '  background-size: 100% 1000%;',
      '  border-radius: 3px;',
      '  transform: scale(140%, 120%);',
      '  filter: blur(4px) brightness(180%);',
      '  z-index: -1;',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：全局界面字体自定义 */
export function buildTypographyModule(config: TeririStyleConfig): string {
  const { uiFontFamily } = config.typography;
  if (!uiFontFamily) {
    return '';
  }

  return [
    '/* === 模块：界面字体排版 === */',
    '.monaco-workbench {',
    `  font-family: ${uiFontFamily};`,
    '}',
  ].join('\n');
}

/** 公共基础关键帧定义（仅在动效开启时输出） */
export function buildSharedKeyframes(): string {
  return [
    '/* === 公共关键帧动画 === */',
    '@keyframes teririFadeIn {',
    '  from { opacity: 0; }',
    '  to { opacity: 1; }',
    '}',
    '@keyframes teririFadeOut {',
    '  from { opacity: 1; }',
    '  to { opacity: 0; }',
    '}',
    '@keyframes teririFadeLightIn {',
    '  0% { color: var(--font-color-0); text-shadow: 0 0 0 var(--font-color-0); }',
    '  100% { color: var(--font-color-1); text-shadow: 0 0 20px var(--font-color-1); }',
    '}',
    '@keyframes teririFadeLightBigIn {',
    '  0% { scale: 1; color: var(--font-color-0); text-shadow: 0 0 0 var(--font-color-0); }',
    '  40% { scale: 1.1; }',
    '  100% { scale: 1; color: var(--font-color-1); text-shadow: 0 0 20px var(--font-color-1); }',
    '}',
    '@keyframes teririFadeBigIn {',
    '  0% { opacity: 0; transform: scale(0.92); }',
    '  40% { opacity: 1; transform: scale(1.03); }',
    '  100% { opacity: 1; transform: scale(1); }',
    '}',
  ].join('\n');
}

/** 系统“减弱动态效果”无障碍降级规则 */
export function buildReducedMotionRule(): string {
  return [
    '/* === 减弱动态效果无障碍兼容 === */',
    '@media (prefers-reduced-motion: reduce) {',
    '  .monaco-workbench *,',
    '  .monaco-workbench *::before,',
    '  .monaco-workbench *::after {',
    '    animation-duration: 0.01ms !important;',
    '    animation-iteration-count: 1 !important;',
    '    transition-duration: 0.01ms !important;',
    '    scroll-behavior: auto !important;',
    '  }',
    '}',
  ].join('\n');
}
