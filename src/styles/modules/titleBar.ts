import { TeririStyleConfig } from '../../types';

/** 模块：顶部自定义标题栏（严禁修改 -webkit-app-region 拖拽语义与窗口控制按钮热区） */
export function buildTitleBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：顶部自定义标题栏 === */',
    '/* 将标题栏半透明背景与毛玻璃下沉至非祖先 ::before 伪元素，避免建立包含块劫持下拉菜单定位；严禁改动 -webkit-app-region、z-index、overflow 与窗口控制按钮热区 */',
    '.part.titlebar {',
    '  background-color: transparent !important;',
    '  border-bottom: 1px solid var(--teriri-border-color);',
    '}',
    '.part.titlebar::before {',
    '  content: "";',
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: -1;',
    '  pointer-events: none;',
    '  background-color: var(--teriri-titlebar-bg, var(--teriri-chrome-bg));',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '}',
    '.part.titlebar .menubar-menu-button {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: background-color var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
    '.part.titlebar .layout-controls-container .action-label {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: background-color var(--teriri-duration-fast) var(--teriri-easing), transform var(--teriri-duration-quick) var(--teriri-easing);',
        ]
      : []),
    '}',
    '.part.titlebar .command-center .action-item.command-center-center {',
    '  background-color: var(--teriri-surface-bg);',
    '  border: var(--teriri-overlay-border);',
    '  border-radius: var(--teriri-radius-sm);',
    ...(config.motion.enabled
      ? [
          '  transition: background-color var(--teriri-duration-fast) var(--teriri-easing), border-color var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.part.titlebar .layout-controls-container .action-item:hover .action-label {',
      '  transform: scale(1.08);',
      '}',
    );
  }

  return parts.join('\n');
}
