import { TeririStyleConfig } from '../../types';

/** 模块：窗口分割区域平滑平移过渡 */
export function buildWindowTransitionModule(config: TeririStyleConfig): string {
  if (!config.motion.enabled) {
    return '';
  }

  return [
    '/* === 模块：窗口平滑平移过渡 === */',
    '.split-view-container > .split-view-view:not(:has(> .terminal-outer-container)) {',
    '  transition-property: top, left, width, height;',
    '  transition-duration: var(--teriri-duration-base);',
    '  transition-timing-function: var(--teriri-easing);',
    '}',
  ].join('\n');
}
