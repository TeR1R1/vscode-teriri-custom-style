import { TeririStyleConfig } from '../../types';

/** 统一排除的虚拟列表与单元格行选择器（避免定宽列表右侧裁切与异常滑入重播） */
const LIST_ROW_EXCLUDED_SELECTORS: readonly string[] = [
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
          '  transition: background-color var(--teriri-duration-fast) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '',
      '/* 列表聚焦与悬停动画（纯合成层 transform / opacity，避免虚拟列表宽度裁切与抖动） */',
      '.monaco-list-row:not(',
      ...excludedRows,
      '  ) {',
      '  transition: transform var(--teriri-duration-base) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);',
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
      '',
      '/* 列表行在渲染时从左侧滑入 */',
      '.monaco-list-row:not(',
      ...excludedRows,
      '  ) {',
      '  animation: scrollingAnimation4 var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '/* 兼容 top 定位与默认 transformOptimization 的 translate3d 首屏渲染抑制 */',
      '.quick-input-widget .monaco-list-rows[style*="top: 0px;"] .monaco-list-row,',
      '.quick-input-widget .monaco-list-rows[style*="translate3d(0px, 0px, 0px)"] .monaco-list-row,',
      '.settings-tree-container .monaco-list-rows[style*="top: 0px;"] .monaco-list-row,',
      '.settings-tree-container .monaco-list-rows[style*="translate3d(0px, 0px, 0px)"] .monaco-list-row {',
      '  animation-duration: 0ms;',
      '}',
      '@keyframes scrollingAnimation4 {',
      '  0% { opacity: 0.5; transform: translateX(-50%); }',
      '  40% { opacity: 0.8; transform: translateX(5%); }',
      '  100% { opacity: 1; transform: translateX(0); }',
      '}',
    );
  }

  return parts.join('\n');
}
