import { TeririStyleConfig } from '../../types';

/** 模块：底部状态栏 */
export function buildStatusBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：底部状态栏 === */',
    'footer.part.statusbar {',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '  border-top: 1px solid var(--teriri-border-color);',
    '}',
    'footer.part.statusbar .statusbar-item > a {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: background-color var(--teriri-duration-fast) var(--teriri-easing), transform var(--teriri-duration-quick) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      'footer.part.statusbar .statusbar-item > a:hover {',
      '  transform: translateY(-1px);',
      '}',
    );
  }

  return parts.join('\n');
}

/** 模块：左侧活动栏 */
export function buildActivityBarModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：左侧活动栏 === */',
    '.part.activitybar {',
    '  backdrop-filter: var(--teriri-backdrop-soft);',
    '}',
    '.part.activitybar .action-item .action-label {',
    '  border-radius: var(--teriri-list-radius);',
    ...(config.motion.enabled
      ? [
          '  transition: transform var(--teriri-duration-fast) var(--teriri-easing), color var(--teriri-duration-fast) var(--teriri-easing);',
        ]
      : []),
    '}',
  ];

  if (config.motion.enabled) {
    parts.push(
      '.part.activitybar .action-item:hover .action-label {',
      '  transform: scale(1.1);',
      '}',
      '.part.activitybar .action-item.checked .action-label {',
      '  transform: scale(1.06);',
      '}',
    );
  }

  return parts.join('\n');
}
