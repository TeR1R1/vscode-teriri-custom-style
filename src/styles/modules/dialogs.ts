import { TeririStyleConfig } from '../../types';

/** 模块：模态确认对话框与内联 Peek 视图 */
export function buildDialogsModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：模态对话框与内联 Peek 视图 === */',
    '.monaco-dialog-modal-block {',
    '  background-color: var(--teriri-overlay-bg) !important;',
    '}',
    '.monaco-dialog-box {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-elevated);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '.monaco-dialog-box .dialog-buttons-row .monaco-button {',
    '  border-radius: var(--teriri-radius-sm);',
    ...(config.motion.enabled
      ? [
          '  transition: transform var(--teriri-duration-quick) var(--teriri-easing), opacity var(--teriri-duration-quick) var(--teriri-easing);',
        ]
      : []),
    '}',
    '.peekview-widget {',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '  overflow: hidden;',
    '}',
    '.peekview-widget .head {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border-bottom: var(--teriri-overlay-border);',
    '}',
    '.peekview-widget .body {',
    '  background-color: var(--teriri-chrome-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.monaco-dialog-modal-block {',
      '  animation: teririFadeIn var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '.monaco-dialog-box {',
      '  animation: teririFadeBigIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      '.monaco-dialog-box .dialog-buttons-row .monaco-button:hover {',
      '  transform: translateY(-1px);',
      '}',
      '.peekview-widget {',
      '  animation: teririFadeBigIn var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
    );
  }

  return parts.join('\n');
}
