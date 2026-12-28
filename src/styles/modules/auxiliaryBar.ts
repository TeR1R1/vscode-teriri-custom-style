import { TeririStyleConfig } from '../../types';

/** 模块：副侧边栏（Chat / 大纲 / 辅助视图，兼容左右停靠） */
export function buildAuxiliaryBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：副侧边栏 === */',
    '.part.auxiliarybar {',
    '  background-color: var(--teriri-chrome-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '}',
    '.part.auxiliarybar.right {',
    '  border-left: 1px solid var(--teriri-border-color);',
    '  border-top-left-radius: var(--teriri-radius-sm);',
    '}',
    '.part.auxiliarybar.left {',
    '  border-right: 1px solid var(--teriri-border-color);',
    '  border-top-right-radius: var(--teriri-radius-sm);',
    '}',
    '.part.auxiliarybar > .composite.title {',
    '  border-bottom: 1px solid var(--teriri-border-color);',
    '}',
    '.part.auxiliarybar .pane-header {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: transform var(--teriri-duration-quick) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
    '.part.auxiliarybar .monaco-list-row {',
    '  border-radius: var(--teriri-list-radius);',
    '}',
    '/* 约束 AI 对话等流式输出区域不做位移缩放干扰 */',
    '.part.auxiliarybar .interactive-session .monaco-list-row {',
    '  transform: none !important;',
    ...(config.motion.enabled ? ['  animation: none !important;'] : []),
    '}',
    '.part.auxiliarybar .composite.title .action-item .action-label {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: transform var(--teriri-duration-quick) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.part.auxiliarybar .composite.title .action-item:hover .action-label {',
      '  transform: translateY(-1px);',
      '}',
      '.part.auxiliarybar .composite.title .action-item.checked .action-label {',
      '  transform: scale(1.03);',
      '}',
      '.part.auxiliarybar > .content > .composite-viewlet {',
      '  animation: teririFadeIn var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
    );
  }

  return parts.join('\n');
}
