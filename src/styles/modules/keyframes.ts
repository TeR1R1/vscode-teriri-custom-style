/** 公共基础关键帧定义（仅在动效开启时输出） */
export function buildSharedKeyframes(): string {
  return [
    '/* === 公共关键帧动画 === */',
    '@keyframes teririFadeIn {',
    '  from { opacity: 0; }',
    '  to { opacity: 1; }',
    '}',
    '@keyframes teririFadeOut {',
    '  from { opacity: 1; }',
    '  to { opacity: 0; }',
    '}',
    '@keyframes teririFadeLightIn {',
    '  0% { color: var(--font-color-0); text-shadow: none; }',
    '  100% { color: var(--font-color-1); text-shadow: var(--teriri-text-shadow-active); }',
    '}',
    '@keyframes teririFadeLightBigIn {',
    '  0% { opacity: 0.75; transform: scale(1); }',
    '  40% { opacity: 1; transform: scale(1.1); }',
    '  100% { opacity: 1; transform: scale(1); }',
    '}',
    '@keyframes teririFadeBigIn {',
    '  0% { opacity: 0; transform: scale(0.92); }',
    '  40% { opacity: 1; transform: scale(1.03); }',
    '  100% { opacity: 1; transform: scale(1); }',
    '}',
  ].join('\n');
}
