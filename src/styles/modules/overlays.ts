import { TeririStyleConfig } from '../../types';

/** 模块：通知中心与弹窗通知 */
export function buildNotificationsModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：通知中心 === */',
    '.notifications-center.visible,',
    '.notifications-toasts .notification-toast {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-elevated);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '/* 仅对通知中心与弹窗通知结构壳层容器透明化，保留内部进度条、滚动条滑块、按钮与列表行高亮 */',
    '.notifications-center.visible > .notifications-center-header,',
    '.notifications-center.visible > .notifications-list-container,',
    '.notifications-center.visible .notifications-list-container > .monaco-list,',
    '.notifications-center.visible .notifications-list-container > .monaco-list > .monaco-scrollable-element,',
    '.notifications-center.visible .notifications-list-container .monaco-list-rows,',
    '.notifications-toasts .notification-toast .notifications-list-container,',
    '.notifications-toasts .notification-toast .notifications-list-container > .monaco-list,',
    '.notifications-toasts .notification-toast .notifications-list-container > .monaco-list > .monaco-scrollable-element,',
    '.notifications-toasts .notification-toast .notifications-list-container .monaco-list-rows {',
    '  background-color: transparent !important;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.notifications-center.visible,',
      '.notifications-toasts .notification-toast {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：右键菜单、上下文下拉浮层与代码操作菜单 */
export function buildMenusModule(config: TeririStyleConfig): string {
  const contextViewExcludedChildren =
    '.monaco-menu-container, .monaco-hover, .action-widget, .monaco-inputbox-message';

  const parts: string[] = [
    '/* === 模块：菜单与上下文浮层 === */',
    '/* 非菜单、非悬浮提示、非代码操作且非输入框校验气泡类上下文浮层由外层 .context-view 承担单层毛玻璃 */',
    `.context-view.monaco-component:not(:has(${contextViewExcludedChildren})) {`,
    '  border-radius: var(--teriri-overlay-radius);',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '}',
    '/* 包含右键菜单、悬浮提示框、代码操作菜单或输入框校验气泡时外层仅作透明定位壳，消除嵌套毛玻璃与双层边框阴影 */',
    `.context-view.monaco-component:has(${contextViewExcludedChildren}) {`,
    '  background-color: transparent !important;',
    '  backdrop-filter: none;',
    '  border: none;',
    '  box-shadow: none;',
    '}',
    '/* 将主菜单与子菜单毛玻璃统一下沉至非祖先 ::before 伪元素，避免建立固定定位包含块与 Backdrop Root 干扰多级子菜单 */',
    '.monaco-menu-container {',
    '  position: relative;',
    '  z-index: 0;',
    '  background-color: transparent !important;',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '.monaco-menu-container::before {',
    '  content: "";',
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: -1;',
    '  pointer-events: none;',
    '  border-radius: inherit;',
    '  background-color: var(--teriri-surface-bg);',
    '  backdrop-filter: var(--teriri-backdrop-elevated);',
    '}',
    '/* 子菜单节点同时携带 .monaco-submenu 与 .monaco-menu-container，本体不施加背景与 backdrop-filter，由 ::before 按需覆写单层毛玻璃 */',
    '.action-item .monaco-submenu {',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '}',
    '.monaco-submenu.monaco-menu-container::before {',
    '  background-color: var(--teriri-submenu-bg);',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '}',
    '/* 代码操作浮层（Quick Fix / 重构菜单）独立承担单层毛玻璃，不施加 overflow: hidden 避免裁切子项 */',
    '.action-widget {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '/* 移除 forwards 避免动画结束后残余 transform 建立持久包含块影响子菜单定位 */',
      '.monaco-menu-container {',
      '  animation: teririRightClickMenuIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      '/* 覆盖全部四个翻转锚点方向（左上、右上、左下、右下）的上下文浮层入场动画 */',
      `.context-view.monaco-component:not(:has(${contextViewExcludedChildren})):is(.top.left, .top.right, .bottom.left, .bottom.right)[style*="left"],`,
      `.context-view.monaco-component:not(:has(${contextViewExcludedChildren})):is(.top.left, .top.right, .bottom.left, .bottom.right)[style*="top"] {`,
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '.action-widget {',
      '  animation: teririFadeBigIn var(--teriri-duration-quick) var(--teriri-easing);',
      '}',
      '@keyframes teririRightClickMenuIn {',
      '  0% { opacity: 0; transform: scale(0.9); }',
      '  40% { opacity: 0.85; transform: scale(1.02); }',
      '  100% { opacity: 1; transform: scale(1); }',
      '}',
    );
  }

  return parts.join('\n');
}
