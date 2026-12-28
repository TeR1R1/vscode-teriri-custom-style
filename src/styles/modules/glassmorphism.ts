import { TeririStyleConfig } from '../../types';

/** 模块：毛玻璃与基础透明支撑 */
export function buildGlassmorphismModule(_config?: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：毛玻璃与透明背景基础支持 === */',
    '.monaco-workbench {',
    '  background-color: var(--vscode-editor-background);',
    '}',
    '.monaco-list-row {',
    '  border-radius: var(--teriri-list-radius);',
    '}',
    '.title.tabs.show-file-icons,',
    '.tabs-and-actions-container {',
    '  background-color: transparent !important;',
    '  border-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel.basepanel.bottom.pane-composite-part .composite.title.has-composite-bar {',
    '  border-top-left-radius: var(--teriri-panel-radius);',
    '  border-top-right-radius: var(--teriri-panel-radius);',
    '}',
    '.part.panel.basepanel.top.pane-composite-part .composite.title.has-composite-bar {',
    '  border-bottom-left-radius: var(--teriri-panel-radius);',
    '  border-bottom-right-radius: var(--teriri-panel-radius);',
    '}',
    '.part.panel.basepanel.left.pane-composite-part .composite.title.has-composite-bar {',
    '  border-top-right-radius: var(--teriri-panel-radius);',
    '  border-bottom-right-radius: var(--teriri-panel-radius);',
    '}',
    '.part.panel.basepanel.right.pane-composite-part .composite.title.has-composite-bar {',
    '  border-top-left-radius: var(--teriri-panel-radius);',
    '  border-bottom-left-radius: var(--teriri-panel-radius);',
    '}',
    'div.monaco-inputbox {',
    '  background-color: transparent !important;',
    '}',
    'div.monaco-split-view2.vertical.separator-border {',
    '  --separator-border: var(--teriri-border-color);',
    '}',
  ];

  return parts.join('\n');
}
