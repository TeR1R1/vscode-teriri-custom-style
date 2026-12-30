import { DEFAULT_CONFIG } from '../../config/defaults';
import { TeririStyleConfig } from '../../types';
import { LIST_ROW_EXCLUDED_SELECTORS } from './scrollbar';

/**
 * 按实际启用的模块与子配置收集需要纳入无障碍降级的扩展动效选择器。
 */
function collectActiveAnimatedSelectors(config: TeririStyleConfig): string[] {
  const { modules, cursor, sidebar } = config;
  const selectors: string[] = [];

  if (modules.scrollbar) {
    selectors.push(
      '.monaco-scrollable-element > .scrollbar > .slider',
      `.monaco-list-row:not(${LIST_ROW_EXCLUDED_SELECTORS.join(', ')})`,
    );
  }

  if (modules.sidebar) {
    selectors.push(
      '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row',
    );
    if (sidebar.showEmojiIndicator) {
      selectors.push(
        '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row span.monaco-icon-name-container::after',
      );
    }
  }

  if (modules.tabs) {
    selectors.push(
      '.tabs-container > .tab',
      '.tabs-container > .tab.active .tab-label',
    );
  }

  if (modules.editor) {
    selectors.push(
      '.monaco-breadcrumb-item',
      'div.active-line-number',
      'div.sticky-widget',
    );
  }

  if (modules.commandPalette) {
    selectors.push(
      'div.quick-input-widget',
      '.monaco-workbench:has(> div.quick-input-widget:not([style*="display: none"]))::before',
      'div.command-center',
      'div.monaco-editor .find-widget',
      '.simple-find-part',
      '.monaco-editor .parameter-hints-widget',
      '.monaco-editor .rename-box',
      '.debug-toolbar',
      '.overflowingContentWidgets .editor-widget.suggest-widget',
      '.monaco-editor .contentWidgets .editor-widget.suggest-widget',
      '.overflowingContentWidgets .monaco-hover:not(.hidden)',
      '.monaco-editor .contentWidgets .monaco-hover:not(.hidden)',
      '.overflowingContentWidgets .suggest-details-container > .suggest-details',
      '.monaco-editor .contentWidgets .suggest-details-container > .suggest-details',
      '.monaco-editor .inline-chat-widget',
      '.monaco-editor .zone-widget .inline-chat:not(:has(.inline-chat-widget))',
    );
  }

  if (modules.statusBar) {
    selectors.push(
      'footer.part.statusbar .statusbar-item > a',
      'footer.part.statusbar .statusbar-item > span.statusbar-item-label',
    );
  }

  if (modules.activityBar) {
    selectors.push(
      '.part.activitybar .action-item .action-label',
      '.part.sidebar > .header-or-footer > .composite-bar-container .action-item .action-label',
      '.part.sidebar > .header-or-footer > .global-activity .action-item .action-label',
    );
  }

  if (modules.notifications) {
    selectors.push(
      '.notifications-center.visible',
      '.notifications-toasts .notification-toast',
    );
  }

  if (modules.menus) {
    selectors.push(
      '.monaco-menu-container',
      '.context-view.monaco-component:not(:has(.monaco-menu-container, .monaco-hover, .action-widget, .monaco-inputbox-message))',
      '.action-widget',
    );
  }

  if (cursor.style === 'rainbow') {
    selectors.push('.monaco-editor.focused .cursors-layer > div.cursor::before');
  }

  if (modules.panel) {
    selectors.push(
      '.part.panel .composite.title .action-item .action-label',
      '.part.panel > .content > .composite.panel',
      '.part.panel > .content > .composite.viewlet',
    );
  }

  if (modules.auxiliaryBar) {
    selectors.push(
      '.part.auxiliarybar .composite.title .action-item .action-label',
      '.part.auxiliarybar > .content > .composite.viewlet',
    );
  }

  if (modules.dialogs) {
    selectors.push(
      '.monaco-dialog-modal-block',
      '.monaco-dialog-box',
      '.monaco-dialog-box .dialog-buttons-row .monaco-button',
      '.peekview-widget',
    );
  }

  if (modules.titleBar) {
    selectors.push(
      '.part.titlebar .menubar-menu-button',
      '.part.titlebar .layout-controls-container .action-label',
      '.part.titlebar .command-center .action-item.command-center-center',
    );
  }

  if (modules.windowTransition) {
    selectors.push(
      '.monaco-workbench:not(:has(.monaco-sash.active)) .split-view-container > .split-view-view:not(:has(.terminal-outer-container, .terminal-editor))',
    );
  }

  return selectors;
}

/** 系统“减弱动态效果”无障碍降级规则（按已启用模块与子配置动态裁剪，不拦截 VS Code 原生加载动画） */
export function buildReducedMotionRule(
  config: TeririStyleConfig = DEFAULT_CONFIG,
): string {
  const selectors = collectActiveAnimatedSelectors(config);
  const lines: string[] = [
    '/* === 减弱动态效果无障碍兼容（仅收敛已启用模块的扩展自身动效） === */',
    '@media (prefers-reduced-motion: reduce) {',
    '  :root,',
    '  .monaco-workbench {',
    '    --teriri-duration-base: 0.01ms;',
    '    --teriri-duration-fast: 0.01ms;',
    '    --teriri-duration-quick: 0.01ms;',
    '    --teriri-duration-slow: 0.01ms;',
    '  }',
  ];

  if (selectors.length > 0) {
    const formattedSelectors = selectors.map((selector, idx) =>
      idx === selectors.length - 1 ? `  ${selector} {` : `  ${selector},`,
    );
    lines.push(
      ...formattedSelectors,
      '    animation-duration: 0.01ms !important;',
      '    animation-iteration-count: 1 !important;',
      '    transition-duration: 0.01ms !important;',
      '  }',
    );
  }

  lines.push('}');
  return lines.join('\n');
}
