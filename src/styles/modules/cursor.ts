import { TeririStyleConfig } from '../../types';

/** 模块：光标样式与低开销静态光晕（彩虹光标使用 GPU 合成层伪元素动画） */
export function buildCursorModule(config: TeririStyleConfig): string {
  const { cursor, motion } = config;
  if (cursor.style === 'default') {
    return '';
  }

  const nonHcWorkbench = '.monaco-workbench:not(.hc-black):not(.hc-light)';
  const darkOnlyWorkbench =
    '.monaco-workbench:not(.vs):not(.hc-black):not(.hc-light)';

  const parts: string[] = [
    '/* === 模块：光标个性化 === */',
    '/* 仅在非高对比度主题下对线形光标覆写像素宽度，完整保留 block、block-outline 与 underline 光标的原生几何尺寸 */',
    `${nonHcWorkbench} .monaco-editor .cursors-layer.cursor-line-style > div.cursor.monaco-mouse-cursor-text,`,
    `${nonHcWorkbench} .monaco-editor .cursors-layer.cursor-line-thin-style > div.cursor.monaco-mouse-cursor-text {`,
    `  width: ${cursor.width}px !important;`,
    '}',
  ];

  let glowShadowColor = 'var(--teriri-cursor-rainbow-glow)';

  if (cursor.style === 'rainbow') {
    parts.push(
      '/* 非空心框光标应用彩虹流光渐变填充，保留 Monaco 原生绝对定位以兼容多光标，避免遮挡 block-outline 空心框内字符 */',
      `${nonHcWorkbench} .monaco-editor .cursors-layer:not(.cursor-block-outline-style) > div.cursor {`,
      '  background: linear-gradient(180deg, #ff0000, #ff7f00, #ffff00, #00ff00, #00ffff, #0000ff, #8b00ff) !important;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
      '/* block-outline 空心框光标保持透明底色，仅通过深浅色自适应语义令牌着色边框以确保下方字符清晰可读 */',
      `${nonHcWorkbench} .monaco-editor .cursors-layer.cursor-block-outline-style > div.cursor {`,
      '  background: transparent !important;',
      '  border-color: var(--teriri-cursor-rainbow-outline) !important;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
    );
    if (motion.enabled) {
      parts.push(
        '/* 彩虹流动动画仅在聚焦编辑器内运行，并隔离在独立 ::before 伪元素层，与 Monaco 原生闪烁动画互不冲突 */',
        `${nonHcWorkbench} .monaco-editor.focused .cursors-layer:not(.cursor-block-outline-style) > div.cursor::before {`,
        '  content: "";',
        '  position: absolute;',
        '  inset: 0;',
        '  border-radius: inherit;',
        '  background: linear-gradient(180deg, #00ffff, #0000ff, #8b00ff, #ff0000, #ff7f00, #ffff00, #00ff00);',
        '  pointer-events: none;',
        '  animation: teririRainbowCursor 8s linear infinite alternate;',
        '}',
        '/* block-outline 空心框彩虹伪元素仅渲染透明内部空心描边层，严禁遮挡字符 */',
        `${nonHcWorkbench} .monaco-editor.focused .cursors-layer.cursor-block-outline-style > div.cursor::before {`,
        '  content: "";',
        '  position: absolute;',
        '  inset: -1px;',
        '  border-radius: inherit;',
        '  background: transparent !important;',
        '  border: 1px solid var(--teriri-cursor-rainbow-accent);',
        '  pointer-events: none;',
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
    glowShadowColor = 'var(--teriri-cursor-color)';
    parts.push(
      '/* 非空心框光标应用主题自适应单色填充，保留 Monaco 原生绝对定位以兼容多光标 */',
      `${nonHcWorkbench} .monaco-editor .cursors-layer:not(.cursor-block-outline-style) > div.cursor {`,
      '  background: var(--teriri-cursor-color) !important;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
      '/* block-outline 空心框光标保持透明底色，仅着色边框以确保下方字符清晰可读 */',
      `${nonHcWorkbench} .monaco-editor .cursors-layer.cursor-block-outline-style > div.cursor {`,
      '  background: transparent !important;',
      '  border-color: var(--teriri-cursor-color) !important;',
      '  border-radius: 2px;',
      '  overflow: visible !important;',
      '}',
    );
  }

  if (cursor.glow) {
    parts.push(
      '/* 浅色与高对比度主题统一关闭光标外发光，避免浅底字符边缘发虚 */',
      `${darkOnlyWorkbench} div.cursor::after {`,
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
    );
  }

  return parts.join('\n');
}
