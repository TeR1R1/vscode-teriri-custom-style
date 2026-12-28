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
    '  backdrop-filter: var(--teriri-backdrop);',
    '  top: 20vh !important;',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    'div.quick-input-widget input[type="text"] {',
    '  border: none;',
    '}',
    'div.quick-input-widget::after {',
    '  content: "";',
    '  position: fixed;',
    '  inset: 0;',
    '  pointer-events: none;',
    '  z-index: -1;',
    '  background-color: var(--teriri-overlay-bg);',
    '}',
    'div.monaco-editor .find-widget {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-strong);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '.overflowingContentWidgets .editor-widget.suggest-widget,',
    '.overflowingOverlayWidgets .suggest-details {',
    '  padding: 0.2rem 0.4rem;',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '}',
    '.monaco-hover:not(.hidden) {',
    '  padding: 1em 2em !important;',
    ...(hoverFontRule ? [hoverFontRule] : []),
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '  width: fit-content !important;',
    '  min-width: 0 !important;',
    '  max-width: min(80vw, 720px) !important;',
    '  max-height: 500px !important;',
    '  overflow-y: auto !important;',
    '  overflow-x: auto !important;',
    '  overflow-wrap: anywhere;',
    '  word-break: break-word;',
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
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '.overflowingContentWidgets .monaco-hover:not(.hidden),',
      '.overflowingOverlayWidgets .suggest-details {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
    );
  }

  return parts.join('\n');
}
