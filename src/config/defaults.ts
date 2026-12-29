import { MotionEasing, TeririStyleConfig } from '../types';

/** 各缓动曲线预设对应的 CSS timing-function */
export const EASING_CURVES: Record<MotionEasing, string> = {
  smooth: 'cubic-bezier(0.22, 1, 0.36, 1)',
  bouncy: 'cubic-bezier(0.41, 0.61, 0, 1.15)',
  snappy: 'cubic-bezier(0.4, 0, 0.2, 1)',
  linear: 'linear',
};

/** 与 package.json contributes.configuration 完全一致的默认配置 */
export const DEFAULT_CONFIG: TeririStyleConfig = {
  enabled: true,
  reloadStrategy: 'prompt',
  workbenchHtmlPath: '',
  autoApplyOnConfigChange: true,
  ui: {
    showStatusBar: true,
  },
  modules: {
    glassmorphism: true,
    sidebar: true,
    editor: true,
    tabs: true,
    commandPalette: true,
    statusBar: true,
    activityBar: true,
    notifications: true,
    menus: true,
    scrollbar: true,
    panel: true,
    auxiliaryBar: true,
    dialogs: true,
    titleBar: true,
    windowTransition: false,
  },
  visual: {
    blur: 12,
    opacity: 0.2,
    brightness: 120,
    saturate: 120,
    borderRadius: 12,
    listRowBorderRadius: 4,
  },
  motion: {
    enabled: true,
    durationScale: 1,
    baseDuration: 300,
    easing: 'smooth',
    tabStyle: 'flip',
    respectReducedMotion: true,
  },
  theme: {
    mode: 'auto',
  },
  cursor: {
    style: 'solid',
    width: 2,
    glow: false,
    color: '#00e5ff',
  },
  typography: {
    uiFontFamily: '',
    hoverFontFamily: '',
    keywordHighlightSelector: 'span.mtk8',
  },
  sidebar: {
    showEmojiIndicator: false,
  },
  customCss: '',
  customCssPath: '',
};
