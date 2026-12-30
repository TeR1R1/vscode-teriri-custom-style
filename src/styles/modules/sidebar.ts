import { TeririStyleConfig } from '../../types';

/** 模块：侧边栏与资源管理器 */
export function buildSidebarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：侧边栏与资源管理器 === */',
    '.part.sidebar {',
    '  background-color: var(--teriri-chrome-bg) !important;',
    '}',
    '.part.sidebar.left {',
    '  border-right: 1px solid var(--teriri-border-color);',
    '  border-top-right-radius: var(--teriri-radius-sm);',
    '}',
    '.part.sidebar.right {',
    '  border-left: 1px solid var(--teriri-border-color);',
    '  border-top-left-radius: var(--teriri-radius-sm);',
    '}',
    '/* 仅对主侧边栏标题栏施加柔和毛玻璃，严禁对主侧边栏内容列表画布施加 backdrop-filter */',
    '.part.sidebar > .composite.title {',
    '  background-color: var(--teriri-chrome-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border-bottom: 1px solid var(--teriri-border-color);',
    '}',
    '.part.sidebar .pane-header {',
    '  border-radius: var(--teriri-list-radius);',
    '}',
    '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row.focused:not(.selected),',
    '.interactive-session .monaco-list-row,',
    '.extensions-list .monaco-list-row {',
    '  transform: none !important;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row {',
      '  animation: teririFileTopIn var(--teriri-duration-fast) var(--teriri-easing);',
      '  transition: transform var(--teriri-duration-quick) var(--teriri-easing), opacity var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row.selected {',
      '  transform: translateX(2px);',
      '}',
      '@keyframes teririFileTopIn {',
      '  0% { opacity: 0; transform: translateY(-40%); }',
      '  40% { opacity: 1; transform: translateY(10%); }',
      '  100% { transform: translateY(0%); }',
      '}',
    );
  }

  if (config.sidebar.showEmojiIndicator) {
    parts.push(
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row.selected span.monaco-icon-name-container::after {',
      '  content: "🔍";',
      '  margin-left: 1em;',
      '  display: inline-block;',
      ...(config.motion.enabled
        ? [
            '  animation: teririFileIndicatorIn var(--teriri-duration-base) var(--teriri-easing);',
          ]
        : []),
      '}',
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row:hover span.monaco-icon-name-container::after {',
      '  content: "👈";',
      '  margin-left: 1em;',
      '  display: inline-block;',
      ...(config.motion.enabled
        ? [
            '  animation: teririFileIndicatorIn var(--teriri-duration-base) var(--teriri-easing);',
          ]
        : []),
      '}',
      ...(config.motion.enabled
        ? [
            '@keyframes teririFileIndicatorIn {',
            '  0% { opacity: 0; transform: translateX(50%); }',
            '  40% { opacity: 1; transform: translateX(2%); }',
            '  100% { transform: translateX(0%); }',
            '}',
          ]
        : []),
    );
  }

  return parts.join('\n');
}
