import { DEFAULT_CONFIG } from '../../config/defaults';
import { TeririStyleConfig } from '../../types';
import { sanitizeCssSelector } from '../sanitizer';

const TERIRI_ANIMATED_SELECTORS: readonly string[] = [
  '.monaco-scrollable-element > .scrollbar > .slider',
  '.monaco-list-row',
  '.explorer-folders-view > .monaco-list > .monaco-scrollable-element .monaco-list-row span.monaco-icon-name-container::after',
  '.tabs-container > .tab',
  '.tabs-container > .tab.active',
  '.monaco-breadcrumb-item',
  'div.active-line-number',
  'div.sticky-widget',
  'div.quick-input-widget',
  '.monaco-workbench:has(> div.quick-input-widget:not([style*="display: none"]))::before',
  'div.command-center',
  'div.ibwrapper',
  '.overflowingContentWidgets .editor-widget.suggest-widget',
  '.overflowingContentWidgets .monaco-hover:not(.hidden)',
  '.overflowingOverlayWidgets .suggest-details',
  'footer.part.statusbar .statusbar-item > a',
  'footer.part.statusbar .statusbar-item > span.statusbar-item-label',
  '.part.activitybar .action-item .action-label',
  '.part.sidebar > .header-or-footer > .composite-bar-container .action-item .action-label',
  '.notifications-center.visible',
  '.notifications-toasts .notification-toast',
  '.monaco-menu-container',
  '.context-view.monaco-component:not(:has(.monaco-menu-container))',
  '.monaco-editor .cursors-layer > div.cursor::before',
  '.part.panel .composite.title .action-item .action-label',
  '.part.panel > .content > .composite-viewlet',
  '.part.auxiliarybar .composite.title .action-item .action-label',
  '.part.auxiliarybar .pane-header',
  '.part.auxiliarybar > .content > .composite-viewlet',
  '.monaco-dialog-modal-block',
  '.monaco-dialog-box',
  '.monaco-dialog-box .dialog-buttons-row .monaco-button',
  '.peekview-widget',
  '.split-view-container > .split-view-view',
];

/** 系统“减弱动态效果”无障碍降级规则（精确收敛至扩展自身动效选择器，不拦截 VS Code 原生加载动画） */
export function buildReducedMotionRule(config?: TeririStyleConfig): string {
  const selectors = [...TERIRI_ANIMATED_SELECTORS];
  if (config) {
    const keywordSelector = sanitizeCssSelector(
      config.typography.keywordHighlightSelector,
      DEFAULT_CONFIG.typography.keywordHighlightSelector,
    );
    if (keywordSelector) {
      selectors.push(keywordSelector);
    }
  }

  const formattedSelectors = selectors
    .map((selector, idx) =>
      idx === selectors.length - 1 ? `  ${selector} {` : `  ${selector},`,
    );

  return [
    '/* === 减弱动态效果无障碍兼容（仅收敛扩展自身动效） === */',
    '@media (prefers-reduced-motion: reduce) {',
    '  :root,',
    '  .monaco-workbench {',
    '    --teriri-duration-base: 0.01ms;',
    '    --teriri-duration-fast: 0.01ms;',
    '    --teriri-duration-quick: 0.01ms;',
    '    --teriri-duration-slow: 0.01ms;',
    '  }',
    ...formattedSelectors,
    '    animation-duration: 0.01ms !important;',
    '    animation-iteration-count: 1 !important;',
    '    transition-duration: 0.01ms !important;',
    '  }',
    '}',
  ].join('\n');
}
