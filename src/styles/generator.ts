import * as fs from 'fs';
import { MODULE_METADATA } from '../config/presets';
import {
  expandHomePath,
  resolveAndValidateCustomCssPath,
} from './customCssPath';
import {
  ExtraStyleSection,
  GenerateCssOptions,
  GeneratedCssResult,
  ModuleToggleConfig,
  TeririStyleConfig,
} from '../types';
import {
  BRAND_FULL_NAME,
  DETECTED_COLOR_THEME_LABELS,
  EXTRA_SECTION_LABELS,
  formatModuleCount,
  formatToggleStatus,
  getEnumOptionLabel,
  MODULE_LABEL_MAP,
  THEME_MODE_OPTIONS,
} from '../ui/copy';
import {
  buildActivityBarModule,
  buildAuxiliaryBarModule,
  buildCommandPaletteModule,
  buildCssVariables,
  buildCursorModule,
  buildDialogsModule,
  buildEditorModule,
  buildGlassmorphismModule,
  buildMenusModule,
  buildNotificationsModule,
  buildPanelModule,
  buildReducedMotionRule,
  buildScrollbarModule,
  buildSharedKeyframes,
  buildSidebarModule,
  buildStatusBarModule,
  buildTabsModule,
  buildTitleBarModule,
  buildTypographyModule,
  buildWindowTransitionModule,
} from './modules';

export { expandHomePath };

/** 转义 CSS 注释文本中的闭合序列，避免路径或告警内容提前终止注释块 */
function escapeCssCommentText(text: string): string {
  return text.replace(/\*\//g, '* /');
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
      extraSections: [],
      warnings: [],
    };
  }

  const chunks: string[] = [];
  const enabledModules: Array<keyof ModuleToggleConfig> = [];
  const extraSections: ExtraStyleSection[] = [];
  const warnings: string[] = [];

  chunks.push(buildCssVariables(config, options.detectedColorTheme));

  if (config.motion.enabled) {
    const sharedKeyframesCss = buildSharedKeyframes(config);
    if (sharedKeyframesCss) {
      chunks.push(sharedKeyframesCss);
    }
  }

  if (config.modules.glassmorphism) {
    chunks.push(buildGlassmorphismModule());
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
    chunks.push(buildTabsModule(config));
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
    chunks.push(buildScrollbarModule(config));
    enabledModules.push('scrollbar');
  }

  if (config.modules.panel) {
    chunks.push(buildPanelModule(config));
    enabledModules.push('panel');
  }

  if (config.modules.auxiliaryBar) {
    chunks.push(buildAuxiliaryBarModule(config));
    enabledModules.push('auxiliaryBar');
  }

  if (config.modules.dialogs) {
    chunks.push(buildDialogsModule(config));
    enabledModules.push('dialogs');
  }

  if (config.modules.titleBar) {
    chunks.push(buildTitleBarModule(config));
    enabledModules.push('titleBar');
  }

  if (config.modules.windowTransition) {
    const windowTransitionCss = buildWindowTransitionModule(config);
    if (windowTransitionCss) {
      chunks.push(windowTransitionCss);
      enabledModules.push('windowTransition');
    }
  }

  const cursorCss = buildCursorModule(config);
  if (cursorCss) {
    chunks.push(cursorCss);
    extraSections.push('cursor');
  }

  const typographyCss = buildTypographyModule(config);
  if (typographyCss) {
    chunks.push(typographyCss);
    extraSections.push('typography');
  }

  if (config.motion.enabled && config.motion.respectReducedMotion) {
    chunks.push(buildReducedMotionRule(config));
  }

  if (config.customCssPath) {
    const resolved = resolveAndValidateCustomCssPath(config.customCssPath);
    if (!resolved.ok) {
      warnings.push(
        resolved.errorMessage ??
          `外部自定义 CSS 路径无效（${config.customCssPath}）。`,
      );
    } else {
      const targetReadPath = resolved.realTargetPath ?? resolved.resolvedPath!;
      const displayPath = resolved.resolvedPath ?? targetReadPath;
      if (!resolved.exists || !resolved.readable) {
        warnings.push(
          resolved.errorMessage ??
            `未能读取外部自定义 CSS 文件（${displayPath}）：目标文件不可读。`,
        );
      } else {
        try {
          const fileContent = fs.readFileSync(targetReadPath, 'utf8').trim();
          if (fileContent) {
            chunks.push(
              `/* === 外部自定义 CSS (${escapeCssCommentText(displayPath)}) === */\n${fileContent}`,
            );
            extraSections.push('customCssFile');
          }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          warnings.push(
            `未能读取外部自定义 CSS 文件（${displayPath}）：${reason}`,
          );
        }
      }
    }
  }

  if (config.customCss.trim()) {
    chunks.push(`/* === 用户自定义 CSS 片段 === */\n${config.customCss.trim()}`);
    extraSections.push('customCssInline');
  }

  return {
    css: chunks.filter(Boolean).join('\n\n'),
    enabledModules,
    extraSections,
    warnings,
  };
}

export interface PreviewCssDocumentResult extends GeneratedCssResult {
  /** 包含诊断头注释与完整生成 CSS 的预览文本 */
  readonly content: string;
}

/**
 * 构建“预览当前生成的 CSS”只读编辑器文档内容（不修改 workbench.html）。
 */
export function buildPreviewCssDocument(
  config: TeririStyleConfig,
  options: GenerateCssOptions = {},
): PreviewCssDocumentResult {
  const generated = generateCss(config, options);
  const themeModeLabel = getEnumOptionLabel(
    THEME_MODE_OPTIONS,
    config.theme.mode,
  );
  const detectedThemeLabel = options.detectedColorTheme
    ? `（当前探测：${DETECTED_COLOR_THEME_LABELS[options.detectedColorTheme]}）`
    : '';
  const themeLine =
    config.theme.mode === 'auto'
      ? `${themeModeLabel}${detectedThemeLabel}`
      : themeModeLabel;
  const modulesLine =
    generated.enabledModules.length > 0
      ? generated.enabledModules.map((key) => MODULE_LABEL_MAP[key]).join('、')
      : '无';
  const extraSectionsLine =
    generated.extraSections.length > 0
      ? generated.extraSections.map((key) => EXTRA_SECTION_LABELS[key]).join('、')
      : '无';
  const moduleCountText = formatModuleCount(
    generated.enabledModules.length,
    MODULE_METADATA.length,
  );

  const headerLines = [
    '/* ============================================================================',
    ` * ${BRAND_FULL_NAME} — 当前生成的 CSS 预览（仅预览，未修改 workbench.html）`,
    ` * 全局开关：${formatToggleStatus(config.enabled)}`,
    ` * 主题适配：${themeLine}`,
    ` * 已启用模块（${moduleCountText}）：${modulesLine}`,
    ` * 附加样式分段（${generated.extraSections.length}）：${extraSectionsLine}`,
  ];

  if (generated.warnings.length > 0) {
    headerLines.push(` * 告警提示（${generated.warnings.length}）：`);
    for (const warning of generated.warnings) {
      headerLines.push(` *   - ${escapeCssCommentText(warning)}`);
    }
  } else {
    headerLines.push(' * 告警提示：无');
  }

  headerLines.push(
    ' * ============================================================================ */',
  );

  const body = config.enabled
    ? generated.css
    : '/* 当前全局总开关为已禁用状态，实际应用时不会向 workbench.html 注入任何样式。 */';

  return {
    ...generated,
    content: `${headerLines.join('\n')}\n\n${body}\n`,
  };
}
