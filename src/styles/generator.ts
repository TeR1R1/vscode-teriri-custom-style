import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  GenerateCssOptions,
  GeneratedCssResult,
  TeririStyleConfig,
} from '../types';
import { resolveAssetsRoot } from './legacyAssets';
import {
  buildActivityBarModule,
  buildCommandPaletteModule,
  buildCssVariables,
  buildCursorModule,
  buildEditorModule,
  buildGlassmorphismModule,
  buildMenusModule,
  buildNotificationsModule,
  buildReducedMotionRule,
  buildScrollbarModule,
  buildSharedKeyframes,
  buildSidebarModule,
  buildStatusBarModule,
  buildTabsModule,
  buildTypographyModule,
  buildWindowTransitionModule,
} from './modules';

function expandHomePath(filePath: string): string {
  if (filePath === '~') {
    return os.homedir();
  }
  if (filePath.startsWith('~/') || filePath.startsWith('~\\')) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

/**
 * 根据用户配置按模块拼装最终注入的 CSS 样式文本。
 */
export function generateCss(
  config: TeririStyleConfig,
  options: GenerateCssOptions = {},
): GeneratedCssResult {
  if (!config.enabled) {
    return {
      css: '',
      enabledModules: [],
      warnings: [],
    };
  }

  const assetsRoot = resolveAssetsRoot(options.assetsRoot);
  const chunks: string[] = [];
  const enabledModules: string[] = [];
  const warnings: string[] = [];

  chunks.push(buildCssVariables(config, options.detectedColorTheme));

  if (config.motion.enabled) {
    chunks.push(buildSharedKeyframes());
  }

  if (config.modules.glassmorphism) {
    chunks.push(buildGlassmorphismModule(config, assetsRoot));
    enabledModules.push('glassmorphism');
  }

  if (config.modules.sidebar) {
    chunks.push(buildSidebarModule(config));
    enabledModules.push('sidebar');
  }

  if (config.modules.editor) {
    chunks.push(buildEditorModule(config));
    enabledModules.push('editor');
  }

  if (config.modules.tabs) {
    chunks.push(buildTabsModule(config, assetsRoot));
    enabledModules.push('tabs');
  }

  if (config.modules.commandPalette) {
    chunks.push(buildCommandPaletteModule(config));
    enabledModules.push('commandPalette');
  }

  if (config.modules.statusBar) {
    chunks.push(buildStatusBarModule(config));
    enabledModules.push('statusBar');
  }

  if (config.modules.activityBar) {
    chunks.push(buildActivityBarModule(config));
    enabledModules.push('activityBar');
  }

  if (config.modules.notifications) {
    chunks.push(buildNotificationsModule(config));
    enabledModules.push('notifications');
  }

  if (config.modules.menus) {
    chunks.push(buildMenusModule(config));
    enabledModules.push('menus');
  }

  if (config.modules.scrollbar) {
    chunks.push(buildScrollbarModule(config, assetsRoot));
    enabledModules.push('scrollbar');
  }

  if (config.modules.windowTransition) {
    const windowTransitionCss = buildWindowTransitionModule(config, assetsRoot);
    if (windowTransitionCss) {
      chunks.push(windowTransitionCss);
      enabledModules.push('windowTransition');
    }
  }

  const cursorCss = buildCursorModule(config);
  if (cursorCss) {
    chunks.push(cursorCss);
    enabledModules.push('cursor');
  }

  const typographyCss = buildTypographyModule(config);
  if (typographyCss) {
    chunks.push(typographyCss);
    enabledModules.push('typography');
  }

  if (config.motion.enabled && config.motion.respectReducedMotion) {
    chunks.push(buildReducedMotionRule());
  }

  if (config.customCssPath) {
    const resolvedCustomPath = path.resolve(expandHomePath(config.customCssPath));
    try {
      const fileContent = fs.readFileSync(resolvedCustomPath, 'utf8').trim();
      if (fileContent) {
        chunks.push(
          `/* === 外部自定义 CSS (${resolvedCustomPath}) === */\n${fileContent}`,
        );
        enabledModules.push('customCssFile');
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      warnings.push(
        `未能读取外部自定义 CSS 文件（${resolvedCustomPath}）：${reason}`,
      );
    }
  }

  if (config.customCss.trim()) {
    chunks.push(`/* === 用户自定义 CSS 片段 === */\n${config.customCss.trim()}`);
    enabledModules.push('customCssInline');
  }

  return {
    css: chunks.filter(Boolean).join('\n\n'),
    enabledModules,
    warnings,
  };
}
