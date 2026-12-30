import { TeririStyleConfig } from '../../types';

/** 模块：模态确认对话框与内联 Peek 视图 */
export function buildDialogsModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：模态对话框与内联 Peek 视图 === */',
    '/* 仅在非高对比度主题下自定义模态确认框遮罩，完整保留高对比度主题原生模态隔离遮罩 */',
    '.monaco-workbench:not(.hc-black):not(.hc-light) .monaco-dialog-modal-block {',
    '  background-color: var(--teriri-dialog-backdrop-bg) !important;',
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
    '/* 移除 overflow: hidden，避免裁切内嵌编辑器的悬停文档与代码补全浮层 */',
    '.peekview-widget {',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '}',
    '.peekview-widget .head {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border-bottom: var(--teriri-overlay-border);',
    '  border-top-left-radius: var(--teriri-overlay-radius);',
    '  border-top-right-radius: var(--teriri-overlay-radius);',
    '}',
    '/* 将毛玻璃背景层下沉至非祖先 ::before 伪元素，避免 .body 为内嵌编辑器固定定位浮层建立包含块 */',
    '.peekview-widget .body {',
    '  position: relative;',
    '  z-index: 0;',
    '  background-color: transparent !important;',
    '  border-bottom-left-radius: var(--teriri-overlay-radius);',
    '  border-bottom-right-radius: var(--teriri-overlay-radius);',
    '}',
    '.peekview-widget .body::before {',
    '  content: "";',
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: -1;',
    '  pointer-events: none;',
    '  border-radius: inherit;',
    '  background-color: var(--teriri-chrome-bg);',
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
