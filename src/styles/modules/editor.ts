import { DEFAULT_CONFIG } from '../../config/defaults';
import { TeririStyleConfig } from '../../types';
import { sanitizeCssSelector } from '../sanitizer';

/** 模块：编辑器区域（行号、粘性滚动、面包屑、关键字高亮） */
export function buildEditorModule(config: TeririStyleConfig): string {
  const parts: string[] = [
    '/* === 模块：编辑器区域 === */',
    'div.sticky-widget {',
    '  background-color: var(--teriri-sticky-bg) !important;',
    '  backdrop-filter: var(--teriri-backdrop-subtle);',
    '  border-bottom: var(--teriri-overlay-border);',
    '  box-shadow: var(--teriri-overlay-shadow-subtle);',
    '  border-bottom-left-radius: var(--teriri-radius-sm);',
    '  border-bottom-right-radius: var(--teriri-radius-sm);',
    '}',
    'div.active-line-number {',
    '  color: var(--teriri-text-glow) !important;',
    '  text-shadow: var(--teriri-text-shadow-active);',
    '}',
  ];

  const keywordSelector = sanitizeCssSelector(
    config.typography.keywordHighlightSelector,
    DEFAULT_CONFIG.typography.keywordHighlightSelector,
  );
  if (keywordSelector) {
    parts.push(
      '/* 关键字高亮采用静态 text-shadow，避免编辑与滚动触发虚拟化词元重绘动画 */',
      `${keywordSelector} {`,
      '  text-shadow: 0 0 6px color-mix(in srgb, currentColor 45%, transparent);',
      '}',
      '/* 使用 :is(...) 封装主题前缀与自定义多选择器，防止逗号列表向深色主题泄漏 */',
      `.monaco-workbench:is(.vs, .hc-black, .hc-light) :is(${keywordSelector}) {`,
      '  text-shadow: none;',
      '}',
    );
  }

  if (config.motion.enabled) {
    parts.push(
      '.monaco-breadcrumb-item {',
      '  animation: teririBreadcrumbIn var(--teriri-duration-base) var(--teriri-easing);',
      '}',
      'div.active-line-number {',
      '  animation: teririFadeLightBigIn var(--teriri-duration-slow) var(--teriri-easing) forwards;',
      '}',
      'div.sticky-widget {',
      '  animation: teririTopIn var(--teriri-duration-slow) var(--teriri-easing) forwards;',
      '}',
      '@keyframes teririBreadcrumbIn {',
      '  0% { opacity: 0; transform: translateX(-50%); }',
      '  40% { opacity: 1; transform: translateX(1%); }',
      '  100% { transform: translateX(0%); }',
      '}',
      '@keyframes teririFadeLightBigIn {',
      '  0% { opacity: 0.75; transform: scale(1); }',
      '  40% { opacity: 1; transform: scale(1.1); }',
      '  100% { opacity: 1; transform: scale(1); }',
      '}',
      '@keyframes teririTopIn {',
      '  0% { transform: translateY(-100%); opacity: 0; }',
      '  100% { transform: translateY(0); opacity: 1; }',
      '}',
    );
  }

  return parts.join('\n');
}
