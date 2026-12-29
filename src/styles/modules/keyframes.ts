import { TeririStyleConfig } from '../../types';

/** 跨模块公共基础关键帧定义（仅在动效开启且存在启用模块引用时按需输出） */
export function buildSharedKeyframes(config?: TeririStyleConfig): string {
  const needFadeIn = config
    ? Boolean(
        config.modules.commandPalette ||
          config.modules.panel ||
          config.modules.auxiliaryBar ||
          config.modules.dialogs,
      )
    : true;
  const needFadeBigIn = config
    ? Boolean(
        config.modules.commandPalette ||
          config.modules.notifications ||
          config.modules.menus ||
          config.modules.dialogs,
      )
    : true;

  if (!needFadeIn && !needFadeBigIn) {
    return '';
  }

  const parts: string[] = ['/* === 公共关键帧动画 === */'];

  if (needFadeIn) {
    parts.push(
      '@keyframes teririFadeIn {',
      '  from { opacity: 0; }',
      '  to { opacity: 1; }',
      '}',
    );
  }

  if (needFadeBigIn) {
    parts.push(
      '@keyframes teririFadeBigIn {',
      '  0% { opacity: 0; transform: scale(0.92); }',
      '  40% { opacity: 1; transform: scale(1.03); }',
      '  100% { opacity: 1; transform: scale(1); }',
      '}',
    );
  }

  return parts.join('\n');
}
