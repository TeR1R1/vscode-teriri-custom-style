import { TeririStyleConfig } from '../../types';

/** 模块：滚动条与列表滚动/聚焦动效（纯合成层 transform / opacity） */
export function buildScrollbarModule(config: TeririStyleConfig): string {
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
      '    .explorer-folders-view .monaco-list-row,',
      '    .interactive-session .monaco-list-row,',
      '    .extensions-list .monaco-list-row,',
      '    .code-cell-row,',
      '    .monaco-editor .overflowingContentWidgets .monaco-list-row',
      '  ) {',
      '  transition: transform var(--teriri-duration-base) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '.monaco-list-row:not(',
      '    .explorer-folders-view .monaco-list-row,',
      '    .interactive-session .monaco-list-row,',
      '    .extensions-list .monaco-list-row,',
      '    .code-cell-row,',
      '    .monaco-editor .overflowingContentWidgets .monaco-list-row',
      '  ):hover {',
      '  transform: translateX(2px);',
      '}',
      '.monaco-list-row:not(',
      '    .explorer-folders-view .monaco-list-row,',
      '    .interactive-session .monaco-list-row,',
      '    .extensions-list .monaco-list-row,',
      '    .code-cell-row,',
      '    .monaco-editor .overflowingContentWidgets .monaco-list-row',
      '  ).focused {',
      '  transform: translateX(6px);',
      '}',
      '',
      '/* 列表行在渲染时从左侧滑入 */',
      '.monaco-list-row:not(',
      '    .explorer-folders-view .monaco-list-row,',
      '    .outline-pane .monaco-list-row,',
      '    .monaco-editor .overflowingContentWidgets .monaco-list-row,',
      '    .action-widget .monaco-list-row,',
      '    .interactive-session .monaco-list-row,',
      '    .extensions-list .monaco-list-row',
      '  ) {',
      '  animation: scrollingAnimation4 var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
      '.quick-input-widget .monaco-list-rows[style*="top: 0px;"] .monaco-list-row,',
      '.settings-tree-container .monaco-list-rows[style*="top: 0px;"] .monaco-list-row {',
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
