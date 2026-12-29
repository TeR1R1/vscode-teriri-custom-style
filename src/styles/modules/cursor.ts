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
      '/* 非空心框光标应用彩虹流光渐变填充，避免遮挡 block-outline 空心框内字符 */',
      '.monaco-editor .cursors-layer:not(.cursor-block-outline-style) > div.cursor {',
      '  position: relative;',
      '  background: linear-gradient(180deg, #ff0000, #ff7f00, #ffff00, #00ff00, #00ffff, #0000ff, #8b00ff) !important;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
      '/* block-outline 空心框光标保持透明底色，仅着色边框以确保下方字符清晰可读 */',
      '.monaco-editor .cursors-layer.cursor-block-outline-style > div.cursor {',
      '  position: relative;',
      '  background: transparent !important;',
      '  border-color: #00e5ff !important;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
    );
    if (motion.enabled) {
      parts.push(
        '/* 彩虹流动动画隔离在独立 ::before 伪元素层，与 Monaco 原生 smooth/phase/expand 闪烁动画互不冲突 */',
        '.monaco-editor .cursors-layer:not(.cursor-block-outline-style) > div.cursor::before {',
        '  content: "";',
        '  position: absolute;',
        '  inset: 0;',
        '  border-radius: inherit;',
        '  background: linear-gradient(180deg, #00ffff, #0000ff, #8b00ff, #ff0000, #ff7f00, #ffff00, #00ff00);',
        '  pointer-events: none;',
        '  will-change: opacity;',
        '  animation: teririRainbowCursor 8s linear infinite alternate;',
        '}',
        '/* block-outline 空心框彩虹伪元素仅渲染透明内部空心描边层，严禁遮挡字符 */',
        '.monaco-editor .cursors-layer.cursor-block-outline-style > div.cursor::before {',
        '  content: "";',
        '  position: absolute;',
        '  inset: -1px;',
        '  border-radius: inherit;',
        '  background: transparent !important;',
        '  border: 1px solid #ff00ff;',
        '  pointer-events: none;',
        '  will-change: opacity;',
        '  animation: teririRainbowCursor 8s linear infinite alternate;',
        '}',
        '@keyframes teririRainbowCursor {',
        '  0% { opacity: 0; }',
        '  50% { opacity: 0.95; }',
        '  100% { opacity: 0.15; }',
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
      '/* 非空心框光标应用自定义单色填充 */',
      '.monaco-editor .cursors-layer:not(.cursor-block-outline-style) > div.cursor {',
      '  position: relative;',
      `  background: ${safeCursorColor} !important;`,
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
      '/* block-outline 空心框光标保持透明底色，仅着色边框以确保下方字符清晰可读 */',
      '.monaco-editor .cursors-layer.cursor-block-outline-style > div.cursor {',
      '  position: relative;',
      '  background: transparent !important;',
      `  border-color: ${safeCursorColor} !important;`,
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
      '  background: transparent !important;',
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
