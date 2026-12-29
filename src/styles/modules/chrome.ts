import { TeririStyleConfig } from '../../types';

/** 模块：底部状态栏 */
export function buildStatusBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：底部状态栏 === */',
    'footer.part.statusbar {',
    '  background-color: var(--teriri-statusbar-bg, var(--teriri-chrome-bg)) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border-top: 1px solid var(--teriri-border-color);',
    '  border-top-left-radius: var(--teriri-radius-sm);',
    '  border-top-right-radius: var(--teriri-radius-sm);',
    '}',
    '/* 保留无文件夹态与调试态状态栏语义背景（调试态置于后方以优先覆盖无文件夹态） */',
    '.monaco-workbench.no-folder footer.part.statusbar {',
    '  background-color: var(--teriri-statusbar-nofolder-bg, var(--teriri-statusbar-bg, var(--teriri-chrome-bg))) !important;',
    '}',
    '.monaco-workbench.debugging footer.part.statusbar {',
    '  background-color: var(--teriri-statusbar-debugging-bg, var(--teriri-statusbar-bg, var(--teriri-chrome-bg))) !important;',
    '}',
    'footer.part.statusbar .statusbar-item > a,',
    'footer.part.statusbar .statusbar-item > span.statusbar-item-label {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: background-color var(--teriri-duration-fast) var(--teriri-easing), transform var(--teriri-duration-quick) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      'footer.part.statusbar .statusbar-item > a:hover,',
      'footer.part.statusbar .statusbar-item > span.statusbar-item-label:hover {',
      '  transform: translateY(-1px);',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：活动栏（兼容左/右/顶/底全部布局位置） */
export function buildActivityBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：活动栏（左/右/顶/底全布局适配） === */',
    '.part.activitybar,',
    '.part.sidebar > .header-or-footer > .composite-bar-container,',
    '.part.sidebar > .header-or-footer > .global-activity {',
    '  background-color: var(--teriri-activitybar-bg, var(--teriri-chrome-bg)) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '}',
    '.part.activitybar.left {',
    '  border-right: 1px solid var(--teriri-border-color);',
    '}',
    '.part.activitybar.right {',
    '  border-left: 1px solid var(--teriri-border-color);',
    '}',
    '.part.activitybar.top,',
    '.part.sidebar > .header.header-or-footer > .composite-bar-container,',
    '.part.sidebar > .header.header-or-footer > .global-activity {',
    '  border-bottom: 1px solid var(--teriri-border-color);',
    '}',
    '.part.activitybar.bottom,',
    '.part.sidebar > .footer.header-or-footer > .composite-bar-container,',
    '.part.sidebar > .footer.header-or-footer > .global-activity {',
    '  border-top: 1px solid var(--teriri-border-color);',
    '}',
    '.part.activitybar .action-item .action-label,',
    '.part.sidebar > .header-or-footer > .composite-bar-container .action-item .action-label,',
    '.part.sidebar > .header-or-footer > .global-activity .action-item .action-label {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: transform var(--teriri-duration-fast) var(--teriri-easing), color var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.part.activitybar .action-item:hover .action-label,',
      '.part.sidebar > .header-or-footer > .composite-bar-container .action-item:hover .action-label,',
      '.part.sidebar > .header-or-footer > .global-activity .action-item:hover .action-label {',
      '  transform: scale(1.1);',
      '}',
      '.part.activitybar .action-item.checked .action-label,',
      '.part.sidebar > .header-or-footer > .composite-bar-container .action-item.checked .action-label,',
      '.part.sidebar > .header-or-footer > .global-activity .action-item.checked .action-label {',
      '  transform: scale(1.06);',
      '}',
    );
  }

  return parts.join('\n');
}
