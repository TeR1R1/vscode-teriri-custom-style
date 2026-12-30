import { TeririStyleConfig } from '../../types';

/** 模块：窗口分割区域平滑平移过渡 */
export function buildWindowTransitionModule(config: TeririStyleConfig): string {
  if (!config.motion.enabled) {
    return '';
  }

  return [
    '/* === 模块：窗口平滑平移过渡 === */',
    '/* 拖拽分割线期间立即禁用过渡，并排除包含终端面板或终端编辑器的视图区域 */',
    '.monaco-workbench:not(:has(.monaco-sash.active)) .split-view-container > .split-view-view:not(:has(.terminal-outer-container, .terminal-editor)) {',
    '  transition-property: top, left, width, height;',
    '  transition-duration: var(--teriri-duration-base);',
    '  transition-timing-function: var(--teriri-easing);',
    '}',
  ].join('\n');
}
