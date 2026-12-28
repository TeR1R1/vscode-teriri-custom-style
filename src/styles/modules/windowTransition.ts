import { TeririStyleConfig } from '../../types';

/** 模块：窗口分割区域平滑平移过渡 */
export function buildWindowTransitionModule(config: TeririStyleConfig): string {
  if (!config.motion.enabled) {
    return '';
  }

  return [
    '/* === 模块：窗口平滑平移过渡 === */',
    '.monaco-workbench:not(:has(.monaco-sash.active))',
    '  .split-view-container',
    '  :is(',
    '    div[style*="top"],',
    '    div[style*="left"],',
    '    div[style*="width"],',
    '    div[style*="height"]',
    '  ):not(',
    '    .monaco-editor .overflowingContentWidgets,',
    '    .monaco-editor .overflowingContentWidgets *,',
    '    .monaco-editor .margin,',
    '    .monaco-editor .margin *,',
    '    .monaco-editor .context-view,',
    '    .monaco-editor .context-view *,',
    '    .editor-scrollable *,',
    '    .monaco-list-rows,',
    '    .monaco-list-rows *,',
    '    .scrollbar,',
    '    .split-view-view:has(> .terminal-outer-container),',
    '    .terminal-outer-container *,',
    '    .notifications-toasts *,',
    '    .zone-widget,',
    '    .monaco-menu-container,',
    '    .webview,',
    '    .webview *',
    '  ) {',
    '  transition-property: top, left, width, height;',
    '  transition-duration: var(--teriri-duration-base);',
    '  transition-timing-function: var(--teriri-easing);',
    '}',
  ].join('\n');
}
