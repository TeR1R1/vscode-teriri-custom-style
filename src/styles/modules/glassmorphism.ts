/** 模块：毛玻璃与基础透明支撑 */
export function buildGlassmorphismModule(): string {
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
    '/* 仅在非高对比度主题下对非重命名输入框启用温和半透明底色，保障深色极低透明度、高对比度与重命名输入框可读性 */',
    '.monaco-workbench:not(.hc-black):not(.hc-light) div.monaco-inputbox:not(.rename-input) {',
    '  background-color: var(--teriri-input-bg) !important;',
    '}',
    'div.monaco-split-view2.vertical.separator-border,',
    'div.monaco-split-view2.horizontal.separator-border {',
    '  --separator-border: var(--teriri-border-color);',
    '}',
  ];

  return parts.join('\n');
}
