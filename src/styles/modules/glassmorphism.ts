import { TeririStyleConfig } from '../../types';

/** 模块：毛玻璃与基础透明支撑 */
export function buildGlassmorphismModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：毛玻璃与透明背景基础支持 === */',
    '.monaco-workbench {',
    '  background-color: var(--vscode-editor-background);',
    '}',
    '.monaco-list-row {',
    '  border-radius: var(--teriri-list-radius);',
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
