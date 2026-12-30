import { TabAnimationStyle, TeririStyleConfig } from '../../types';

interface TabAnimationSpec {
  readonly keyframe: string;
  readonly origin: string;
  readonly keyframesCss: readonly string[];
}

const TAB_ANIMATION_SPECS: Record<TabAnimationStyle, TabAnimationSpec> = {
  flip: {
    keyframe: 'openTab1',
    origin: 'center',
    keyframesCss: [
      '@keyframes openTab1 {',
      '  from { opacity: 0; transform: rotateX(-90deg); }',
      '  to { opacity: 1; transform: rotateX(0); }',
      '}',
    ],
  },
  scale: {
    keyframe: 'openTab2',
    origin: 'left',
    keyframesCss: [
      '@keyframes openTab2 {',
      '  from { opacity: 0; transform: translateX(-50%) scale(0); }',
      '  to { opacity: 1; transform: translateX(0) scale(1); }',
      '}',
    ],
  },
  slide: {
    keyframe: 'openTab3',
    origin: 'left',
    keyframesCss: [
      '@keyframes openTab3 {',
      '  from { opacity: 0; transform: translateX(-50%); }',
      '  to { opacity: 1; transform: translateX(0); }',
      '}',
    ],
  },
};

/** 模块：标签页样式与动效（纯模块化内聚 flip / scale / slide 三套入场关键帧） */
export function buildTabsModule(config: TeririStyleConfig): string {
  const tabAnim = TAB_ANIMATION_SPECS[config.motion.tabStyle];
  const parts: string[] = [
    '/* === 模块：标签页 === */',
    '.tabs-container > .tab {',
    '  border-top-left-radius: var(--teriri-list-radius);',
    '  border-top-right-radius: var(--teriri-list-radius);',
    '  z-index: 2;',
    ...(config.motion.enabled
      ? [
          `  transform-origin: ${tabAnim.origin};`,
          `  animation: ${tabAnim.keyframe} var(--teriri-duration-base) var(--teriri-easing);`,
          '  transition: color var(--teriri-duration-fast) var(--teriri-easing), text-shadow var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
    '/* 悬停仅通过过渡切换文字颜色与光晕，不覆写 animation 避免鼠标移出后重播入场动画 */',
    '.tabs-container > .tab:hover {',
    '  color: var(--vscode-tab-hoverForeground, var(--vscode-tab-activeForeground));',
    '  text-shadow: var(--teriri-text-shadow-active);',
    '}',
    '.tabs-container > .tab.active {',
    '  border-bottom: 1px solid var(--tab-border-bottom-color);',
    '  color: var(--vscode-tab-activeForeground);',
    '  text-shadow: var(--teriri-text-shadow-active);',
    '  box-shadow: inset 0 -6px 16px -16px var(--tab-border-bottom-color);',
    '}',
    '.tabs-container > .tab.active:hover {',
    '  color: var(--vscode-tab-activeForeground);',
    '  text-shadow: var(--teriri-text-shadow-active);',
    '}',
    '/* 高对比度主题下关闭活动标签页内阴影，保留原生高对比度边框 */',
    '.monaco-workbench.hc-black .tabs-container > .tab.active,',
    '.monaco-workbench.hc-light .tabs-container > .tab.active {',
    '  box-shadow: none;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '/* 激活态仅执行 teririTabActive，避免与入场关键帧在同周期内对 transform/opacity 互相覆盖 */',
      '.tabs-container > .tab.active {',
      '  animation: teririTabActive var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      '@keyframes teririTabActive {',
      '  0% { opacity: 0.85; transform: scale(1); }',
      '  40% { opacity: 1; transform: scale(1.04); }',
      '  100% { opacity: 1; transform: scale(1); }',
      '}',
      ...tabAnim.keyframesCss,
    );
  }

  return parts.join('\n');
}
