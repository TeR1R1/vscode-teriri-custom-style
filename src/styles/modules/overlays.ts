import { TeririStyleConfig } from '../../types';

/** 模块：通知中心与弹窗通知 */
export function buildNotificationsModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：通知中心 === */',
    '.notifications-center.visible,',
    '.notifications-toasts .notification-toast {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-strong);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '.notifications-center.visible div {',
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

/** 模块：右键菜单、上下文菜单与悬浮提示框 */
export function buildMenusModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：菜单与上下文浮层 === */',
    '.context-view.monaco-component {',
    '  border-radius: var(--teriri-overlay-radius);',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '}',
    '.monaco-menu-container {',
    '  background-color: var(--teriri-surface-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-strong);',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-elevated);',
    '}',
    '.action-item .monaco-submenu {',
    '  background-color: var(--teriri-submenu-bg) !important;',
    '  border-radius: var(--teriri-overlay-radius);',
    '  border: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.monaco-menu-container {',
      '  animation: teririRightClickMenuIn var(--teriri-duration-base) var(--teriri-easing) forwards;',
      '}',
      '.context-view.monaco-component.bottom.left[style*="left"],',
      '.context-view.monaco-component.bottom.left[style*="top"] {',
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
