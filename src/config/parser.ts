import {
  ConfigReader,
  CursorStyle,
  MotionEasing,
  ReloadStrategy,
  TabAnimationStyle,
  TeririStyleConfig,
  ThemeMode,
} from '../types';
import { DEFAULT_CONFIG } from './defaults';

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function readEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * 将扁平或嵌套的普通对象包装为 ConfigReader，便于单元测试与脚本调用。
 */
export function createMapConfigReader(
  source: Record<string, unknown>,
): ConfigReader {
  return {
    get<T>(section: string): T | undefined {
      if (Object.prototype.hasOwnProperty.call(source, section)) {
        return source[section] as T;
      }
      const parts = section.split('.');
      let current: unknown = source;
      for (const part of parts) {
        if (
          current &&
          typeof current === 'object' &&
          Object.prototype.hasOwnProperty.call(current, part)
        ) {
          current = (current as Record<string, unknown>)[part];
        } else {
          return undefined;
        }
      }
      return current as T;
    },
  };
}

/**
 * 解析并规范化用户配置，确保所有数值位于安全范围、枚举值合法。
 */
export function parseConfig(reader: ConfigReader): TeririStyleConfig {
  const d = DEFAULT_CONFIG;

  return {
    enabled: readBoolean(reader.get('enabled'), d.enabled),
    reloadStrategy: readEnum<ReloadStrategy>(
      reader.get('reloadStrategy'),
      ['prompt', 'auto', 'none'],
      d.reloadStrategy,
    ),
    workbenchHtmlPath: readString(
      reader.get('workbenchHtmlPath'),
      d.workbenchHtmlPath,
    ),
    autoApplyOnConfigChange: readBoolean(
      reader.get('autoApplyOnConfigChange'),
      d.autoApplyOnConfigChange,
    ),
    ui: {
      showStatusBar: readBoolean(
        reader.get('ui.showStatusBar'),
        d.ui.showStatusBar,
      ),
    },
    modules: {
      glassmorphism: readBoolean(
        reader.get('modules.glassmorphism'),
        d.modules.glassmorphism,
      ),
      sidebar: readBoolean(reader.get('modules.sidebar'), d.modules.sidebar),
      editor: readBoolean(reader.get('modules.editor'), d.modules.editor),
      tabs: readBoolean(reader.get('modules.tabs'), d.modules.tabs),
      commandPalette: readBoolean(
        reader.get('modules.commandPalette'),
        d.modules.commandPalette,
      ),
      statusBar: readBoolean(
        reader.get('modules.statusBar'),
        d.modules.statusBar,
      ),
      activityBar: readBoolean(
        reader.get('modules.activityBar'),
        d.modules.activityBar,
      ),
      notifications: readBoolean(
        reader.get('modules.notifications'),
        d.modules.notifications,
      ),
      menus: readBoolean(reader.get('modules.menus'), d.modules.menus),
      scrollbar: readBoolean(
        reader.get('modules.scrollbar'),
        d.modules.scrollbar,
      ),
      panel: readBoolean(reader.get('modules.panel'), d.modules.panel),
      auxiliaryBar: readBoolean(
        reader.get('modules.auxiliaryBar'),
        d.modules.auxiliaryBar,
      ),
      dialogs: readBoolean(reader.get('modules.dialogs'), d.modules.dialogs),
      titleBar: readBoolean(reader.get('modules.titleBar'), d.modules.titleBar),
      windowTransition: readBoolean(
        reader.get('modules.windowTransition'),
        d.modules.windowTransition,
      ),
    },
    visual: {
      blur: clampNumber(reader.get('visual.blur'), d.visual.blur, 0, 40),
      opacity: clampNumber(
        reader.get('visual.opacity'),
        d.visual.opacity,
        0,
        1,
      ),
      brightness: clampNumber(
        reader.get('visual.brightness'),
        d.visual.brightness,
        50,
        200,
      ),
      saturate: clampNumber(
        reader.get('visual.saturate'),
        d.visual.saturate,
        50,
        250,
      ),
      borderRadius: clampNumber(
        reader.get('visual.borderRadius'),
        d.visual.borderRadius,
        0,
        28,
      ),
      listRowBorderRadius: clampNumber(
        reader.get('visual.listRowBorderRadius'),
        d.visual.listRowBorderRadius,
        0,
        16,
      ),
    },
    motion: {
      enabled: readBoolean(reader.get('motion.enabled'), d.motion.enabled),
      durationScale: clampNumber(
        reader.get('motion.durationScale'),
        d.motion.durationScale,
        0.2,
        3,
      ),
      baseDuration: clampNumber(
        reader.get('motion.baseDuration'),
        d.motion.baseDuration,
        50,
        1000,
      ),
      easing: readEnum<MotionEasing>(
        reader.get('motion.easing'),
        ['smooth', 'bouncy', 'snappy', 'linear'],
        d.motion.easing,
      ),
      tabStyle: readEnum<TabAnimationStyle>(
        reader.get('motion.tabStyle'),
        ['flip', 'scale', 'slide'],
        d.motion.tabStyle,
      ),
      respectReducedMotion: readBoolean(
        reader.get('motion.respectReducedMotion'),
        d.motion.respectReducedMotion,
      ),
    },
    theme: {
      mode: readEnum<ThemeMode>(
        reader.get('theme.mode'),
        ['auto', 'dark', 'light'],
        d.theme.mode,
      ),
    },
    cursor: {
      style: readEnum<CursorStyle>(
        reader.get('cursor.style'),
        ['rainbow', 'solid', 'default'],
        d.cursor.style,
      ),
      width: clampNumber(reader.get('cursor.width'), d.cursor.width, 1, 8),
      glow: readBoolean(reader.get('cursor.glow'), d.cursor.glow),
      color: readString(reader.get('cursor.color'), d.cursor.color) || d.cursor.color,
    },
    typography: {
      uiFontFamily: readString(
        reader.get('typography.uiFontFamily'),
        d.typography.uiFontFamily,
      ),
      hoverFontFamily: readString(
        reader.get('typography.hoverFontFamily'),
        d.typography.hoverFontFamily,
      ),
      keywordHighlightSelector: readString(
        reader.get('typography.keywordHighlightSelector'),
        d.typography.keywordHighlightSelector,
      ),
    },
    sidebar: {
      showEmojiIndicator: readBoolean(
        reader.get('sidebar.showEmojiIndicator'),
        d.sidebar.showEmojiIndicator,
      ),
    },
    customCss:
      typeof reader.get('customCss') === 'string'
        ? (reader.get<string>('customCss') as string)
        : d.customCss,
    customCssPath: readString(
      reader.get('customCssPath'),
      d.customCssPath,
    ),
  };
}
