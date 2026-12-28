import { DEFAULT_CONFIG } from '../../config/defaults';
import { TeririStyleConfig } from '../../types';
import { sanitizeCssColor } from '../sanitizer';

/** 模块：光标样式与低开销静态光晕（彩虹光标使用 GPU 合成层伪元素动画） */
export function buildCursorModule(config: TeririStyleConfig): string {
  const { cursor, motion } = config;
  if (cursor.style === 'default') {
    return '';
  }

  const parts: string[] = [
    '/* === 模块：光标个性化 === */',
    '/* 仅对线形光标覆写像素宽度，完整保留 block、block-outline 与 underline 光标的原生几何尺寸 */',
    '.monaco-editor .cursors-layer.cursor-line-style > div.cursor.monaco-mouse-cursor-text,',
    '.monaco-editor .cursors-layer.cursor-line-thin-style > div.cursor.monaco-mouse-cursor-text {',
    `  width: ${cursor.width}px !important;`,
    '}',
  ];

  let glowShadowColor = 'rgba(0, 229, 255, 0.75)';

  if (cursor.style === 'rainbow') {
    parts.push(
      'div.cursor {',
      '  position: relative;',
      '  background: linear-gradient(180deg, #ff0000, #ff7f00, #ffff00, #00ff00, #00ffff, #0000ff, #8b00ff) !important;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
    );
    if (motion.enabled) {
      parts.push(
        '/* 彩虹流动动画隔离在独立 ::before 伪元素层，与 Monaco 原生 smooth/phase/expand 闪烁动画互不冲突 */',
        '.monaco-editor .cursors-layer > div.cursor::before {',
        '  content: "";',
        '  position: absolute;',
        '  inset: 0;',
        '  border-radius: inherit;',
        '  background: linear-gradient(180deg, #00ffff, #0000ff, #8b00ff, #ff0000, #ff7f00, #ffff00, #00ff00);',
        '  pointer-events: none;',
        '  will-change: transform, opacity;',
        '  animation: teririRainbowCursor 8s linear infinite alternate;',
        '}',
        '@keyframes teririRainbowCursor {',
        '  0% { opacity: 0; transform: translateY(0) scaleY(1); }',
        '  50% { opacity: 0.95; transform: translateY(0) scaleY(1); }',
        '  100% { opacity: 0.15; transform: translateY(0) scaleY(1); }',
        '}',
      );
    }
  } else if (cursor.style === 'solid') {
    const safeCursorColor = sanitizeCssColor(
      cursor.color,
      DEFAULT_CONFIG.cursor.color,
    );
    glowShadowColor = safeCursorColor;
    parts.push(
      'div.cursor {',
      `  background: ${safeCursorColor} !important;`,
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
    );
  }

  if (cursor.glow) {
    parts.push(
      'div.cursor::after {',
      '  content: "";',
      '  position: absolute;',
      '  inset: -1px;',
      '  border-radius: 3px;',
      `  box-shadow: 0 0 6px ${glowShadowColor};`,
      '  opacity: 0.5;',
      '  pointer-events: none;',
      '  z-index: -1;',
      '}',
      '.monaco-workbench.hc-black div.cursor::after,',
      '.monaco-workbench.hc-light div.cursor::after {',
      '  display: none !important;',
      '}',
    );
  }

  return parts.join('\n');
}
