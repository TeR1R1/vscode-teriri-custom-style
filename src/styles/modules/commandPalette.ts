import { DEFAULT_CONFIG } from '../../config/defaults';
import { TeririStyleConfig } from '../../types';
import { sanitizeFontFamily } from '../sanitizer';

/** 模块：命令面板、代码提示框、悬停文档与查找替换弹窗 */
export function buildCommandPaletteModule(config: TeririStyleConfig): string {
  const safeHoverFontFamily = sanitizeFontFamily(
    config.typography.hoverFontFamily,
    DEFAULT_CONFIG.typography.hoverFontFamily,
  );
  const hoverFontRule = safeHoverFontFamily
    ? `  font-family: ${safeHoverFontFamily};`
    : '';

  const parts: string[] = [
    '/* === 模块：命令面板与浮层弹窗 === */',
    'div.quick-input-widget {',
    '  --vscode-quickInput-background: transparent !important;',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-elevated);',
    '  top: clamp(32px, 14vh, 160px) !important;',
    '  max-height: calc(100vh - clamp(32px, 14vh, 160px) - 24px);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '/* 约束命令面板内部列表最大高度，避免矮窗口下结果列表溢出视口底部 */',
    'div.quick-input-widget .quick-input-list .monaco-list {',
    '  max-height: calc(100vh - clamp(32px, 14vh, 160px) - 104px) !important;',
    '}',
    'div.quick-input-widget input[type="text"] {',
    '  border: none;',
    '}',
    '/* 将命令面板全视口压暗遮罩外置至工作台根容器，避免被面板自身的 backdrop-filter/transform 包含块截断 */',
    '.monaco-workbench:has(> div.quick-input-widget:not([style*="display: none"]))::before {',
    '  content: "";',
    '  position: fixed;',
    '  inset: 0;',
    '  pointer-events: none;',
    '  z-index: 2500;',
    '  background-color: var(--teriri-overlay-bg);',
    '}',
    'div.monaco-editor .find-widget {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-elevated);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '.overflowingContentWidgets .editor-widget.suggest-widget,',
    '.overflowingOverlayWidgets .suggest-details {',
    '  padding: var(--teriri-overlay-padding-compact);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '}',
    '/* 悬停框仅应用视觉外观与断行保护，不覆写尺寸与外层滚动条以兼容可拖拽缩放 */',
    '.monaco-hover:not(.hidden) {',
    ...(hoverFontRule ? [hoverFontRule] : []),
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  overflow-wrap: anywhere;',
    '  word-break: break-word;',
    '}',
    '/* 仅对编辑器内容悬停区统一舒适内边距，排除工作台紧凑短提示框（.monaco-workbench-hover） */',
    '.monaco-hover:not(.hidden):not(.monaco-workbench-hover) .monaco-hover-content {',
    '  padding: var(--teriri-overlay-padding);',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      'div.quick-input-widget {',
      '  animation: teririFadeBigIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      '.monaco-workbench:has(> div.quick-input-widget:not([style*="display: none"]))::before {',
      '  animation: teririFadeIn var(--teriri-duration-slow) ease;',
      '}',
      'div.command-center {',
      '  animation: teririFadeIn var(--teriri-duration-base) ease;',
      '}',
      'div.command-center.hide {',
      '  animation: teririFadeOut var(--teriri-duration-fast) ease;',
      '}',
      '.overflowingContentWidgets .editor-widget.suggest-widget {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '.overflowingContentWidgets .monaco-hover:not(.hidden),',
      '.overflowingOverlayWidgets .suggest-details {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '@keyframes teririFadeOut {',
      '  from { opacity: 1; }',
      '  to { opacity: 0; }',
      '}',
    );
  }

  return parts.join('\n');
}
