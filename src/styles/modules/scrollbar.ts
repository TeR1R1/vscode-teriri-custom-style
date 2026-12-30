import { TeririStyleConfig } from '../../types';

/** 统一排除的虚拟列表与单元格行选择器（避免定宽列表右侧裁切与异常滑入重播） */
export const LIST_ROW_EXCLUDED_SELECTORS: readonly string[] = [
  '.explorer-folders-view .monaco-list-row',
  '.outline-pane .monaco-list-row',
  '.interactive-session .monaco-list-row',
  '.extensions-list .monaco-list-row',
  '.code-cell-row',
  '.markdown-cell-row',
  '.action-widget .monaco-list-row',
  '.settings-tree-container .monaco-list-row',
  '.quick-input-list .monaco-list-row',
  '.monaco-editor .overflowingContentWidgets .monaco-list-row',
  '.notifications-list-container .monaco-list-row',
  '.monaco-select-box-dropdown-container .monaco-list-row',
  '.peekview-widget .monaco-list-row',
  '.monaco-editor .contentWidgets .monaco-list-row',
];

/** 模块：滚动条与列表滚动/聚焦动效（纯合成层 transform / opacity） */
export function buildScrollbarModule(config: TeririStyleConfig): string {
  const excludedRows = LIST_ROW_EXCLUDED_SELECTORS.map((selector, index) =>
    index === LIST_ROW_EXCLUDED_SELECTORS.length - 1
      ? `    ${selector}`
      : `    ${selector},`,
  );

  const parts: string[] = [
    '/* === 模块：滚动条与列表滚动/聚焦 === */',
    '.monaco-scrollable-element > .scrollbar > .slider {',
    '  border-radius: 999px;',
    ...(config.motion.enabled
      ? [
          '  transition: opacity var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '',
      '/* 列表行入场滑入、悬停与聚焦动画（纯合成层 transform / opacity，避免虚拟列表宽度裁切与抖动） */',
      '.monaco-list-row:not(',
      ...excludedRows,
      '  ) {',
      '  transition: transform var(--teriri-duration-base) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);',
      '  animation: teririListRowSlideIn var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '.monaco-list-row:not(',
      ...excludedRows,
      '  ):hover {',
      '  transform: translateX(2px);',
      '}',
      '.monaco-list-row:not(',
      ...excludedRows,
      '  ).focused {',
      '  transform: translateX(6px);',
      '}',
      '@keyframes teririListRowSlideIn {',
      '  0% { opacity: 0.5; transform: translateX(-50%); }',
      '  40% { opacity: 0.8; transform: translateX(5%); }',
      '  100% { opacity: 1; transform: translateX(0); }',
      '}',
    );
  }

  return parts.join('\n');
}
