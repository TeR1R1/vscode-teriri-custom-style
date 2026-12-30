import { TeririStyleConfig } from '../../types';

/** 模块：底部面板（终端、输出、问题与调试控制台） */
export function buildPanelModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：底部面板 === */',
    '.part.panel.basepanel.pane-composite-part {',
    '  background-color: var(--teriri-panel-bg, var(--teriri-chrome-bg)) !important;',
    '}',
    '.part.panel.basepanel.bottom.pane-composite-part {',
    '  border-top: 1px solid var(--teriri-border-color);',
    '  border-top-left-radius: var(--teriri-radius-sm);',
    '  border-top-right-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel.basepanel.top.pane-composite-part {',
    '  border-bottom: 1px solid var(--teriri-border-color);',
    '  border-bottom-left-radius: var(--teriri-radius-sm);',
    '  border-bottom-right-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel.basepanel.left.pane-composite-part {',
    '  border-right: 1px solid var(--teriri-border-color);',
    '  border-top-right-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel.basepanel.right.pane-composite-part {',
    '  border-left: 1px solid var(--teriri-border-color);',
    '  border-top-left-radius: var(--teriri-radius-sm);',
    '}',
    '/* 面板头部柔化玻璃层次，避免对终端画布（.xterm-screen / canvas）施加模糊滤镜 */',
    '.part.panel.basepanel.pane-composite-part > .composite.title {',
    '  background-color: var(--teriri-panel-bg, var(--teriri-chrome-bg)) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border-bottom: 1px solid var(--teriri-border-color);',
    '}',
    '/* 四向停靠面板标题栏仅在外缘施加与外框一致的 --teriri-radius-sm 圆角，消除与内容区及外框接缝错位 */',
    '.part.panel.basepanel.bottom.pane-composite-part .composite.title.has-composite-bar {',
    '  border-top-left-radius: var(--teriri-radius-sm);',
    '  border-top-right-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel.basepanel.left.pane-composite-part .composite.title.has-composite-bar {',
    '  border-top-right-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel.basepanel.right.pane-composite-part .composite.title.has-composite-bar {',
    '  border-top-left-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel.basepanel.pane-composite-part > .content {',
    '  border-radius: var(--teriri-radius-sm);',
    '}',
    '.part.panel .composite.title .action-item .action-label {',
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
      '.part.panel .composite.title .action-item:hover .action-label {',
      '  transform: translateY(-1px);',
      '}',
      '.part.panel .composite.title .action-item.checked .action-label {',
      '  transform: scale(1.03);',
      '}',
      '.part.panel > .content > .composite.panel,',
      '.part.panel > .content > .composite.viewlet {',
      '  animation: teririFadeIn var(--teriri-duration-fast) var(--teriri-easing);',
      '}',
    );
  }

  return parts.join('\n');
}
