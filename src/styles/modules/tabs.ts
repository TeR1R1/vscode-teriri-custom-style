import { TabAnimationStyle, TeririStyleConfig } from '../../types';

interface TabAnimationSpec {
  readonly keyframe: string;
  readonly origin: string;
  readonly keyframesCss: readonly string[];
}

const TAB_ANIMATION_SPECS: Record<TabAnimationStyle, TabAnimationSpec> = {
  flip: {
    keyframe: 'teririTabFlipIn',
    origin: 'center',
    keyframesCss: [
      '@keyframes teririTabFlipIn {',
      '  from { opacity: 0; transform: rotateX(-90deg); }',
      '  to { opacity: 1; transform: rotateX(0); }',
      '}',
    ],
  },
  scale: {
    keyframe: 'teririTabScaleIn',
    origin: 'left',
    keyframesCss: [
      '@keyframes teririTabScaleIn {',
      '  from { opacity: 0; transform: translateX(-50%) scale(0); }',
      '  to { opacity: 1; transform: translateX(0) scale(1); }',
      '}',
    ],
  },
  slide: {
    keyframe: 'teririTabSlideIn',
    origin: 'left',
    keyframesCss: [
      '@keyframes teririTabSlideIn {',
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
        ]
      : []),
    '}',
    '/* 悬停即时切换文字颜色与光晕，避免 color/text-shadow 主线程重绘过渡与入场动画重播 */',
    '.editor-group-container.active .tabs-container > .tab:hover {',
    '  color: var(--vscode-tab-hoverForeground, var(--vscode-tab-activeForeground));',
    '  text-shadow: var(--teriri-text-shadow-active);',
    '}',
    '.editor-group-container.active .tabs-container > .tab.active {',
    '  border-bottom: 1px solid var(--tab-border-bottom-color);',
    '  color: var(--vscode-tab-activeForeground);',
    '  text-shadow: var(--teriri-text-shadow-active);',
    '  box-shadow: inset 0 -6px 16px -16px var(--tab-border-bottom-color);',
    '}',
    '.editor-group-container.active .tabs-container > .tab.active:hover {',
    '  color: var(--vscode-tab-activeForeground);',
    '  text-shadow: var(--teriri-text-shadow-active);',
    '}',
    '/* 多编辑器分屏下，非聚焦编辑器组活动与悬停标签页明确回退至非聚焦语义色并关闭发光与内阴影 */',
    '.editor-group-container:not(.active) .tabs-container > .tab.active {',
    '  color: var(--vscode-tab-unfocusedActiveForeground, var(--vscode-tab-activeForeground));',
    '  text-shadow: none;',
    '  box-shadow: none;',
    '}',
    '.editor-group-container:not(.active) .tabs-container > .tab:hover,',
    '.editor-group-container:not(.active) .tabs-container > .tab.active:hover {',
    '  color: var(--vscode-tab-unfocusedHoverForeground, var(--vscode-tab-unfocusedActiveForeground, var(--vscode-tab-activeForeground)));',
    '  text-shadow: none;',
    '}',
    '/* 高对比度主题下关闭活动标签页内阴影，保留原生高对比度边框 */',
    '.monaco-workbench.hc-black .editor-group-container.active .tabs-container > .tab.active,',
    '.monaco-workbench.hc-light .editor-group-container.active .tabs-container > .tab.active {',
    '  box-shadow: none;',
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '/* 将激活脉冲下沉至子元素 .tab-label，不覆写父级 .tab 的 animation，防止标签失焦时重播入场动画 */',
      '.tabs-container > .tab.active .tab-label {',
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
