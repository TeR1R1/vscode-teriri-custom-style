import { TeririStyleConfig } from '../types';
import { BRAND_SHORT_NAME } from '../ui/copy';
import { DEFAULT_CONFIG } from './defaults';
import { createMapConfigReader, parseConfig } from './parser';
import { flattenConfig } from './presets';

/** 标准 JSON 配置档案架构版本号 */
export const PROFILE_SCHEMA_VERSION = 1;

/** 严格绑定本机环境、导入导出时始终排除的受保护键 */
const ALWAYS_EXCLUDED_PROFILE_KEYS = new Set<string>(['workbenchHtmlPath']);

/** 禁止出现在导入配置中的原型链污染敏感键 */
const FORBIDDEN_OBJECT_KEYS = new Set<string>([
  '__proto__',
  'constructor',
  'prototype',
]);

/** 布尔类型配置键集合 */
const BOOLEAN_PROFILE_KEYS = new Set<string>([
  'enabled',
  'autoApplyOnConfigChange',
  'ui.showStatusBar',
  'modules.glassmorphism',
  'modules.sidebar',
  'modules.editor',
  'modules.tabs',
  'modules.commandPalette',
  'modules.statusBar',
  'modules.activityBar',
  'modules.notifications',
  'modules.menus',
  'modules.scrollbar',
  'modules.panel',
  'modules.auxiliaryBar',
  'modules.dialogs',
  'modules.titleBar',
  'modules.windowTransition',
  'motion.enabled',
  'motion.respectReducedMotion',
  'cursor.glow',
  'sidebar.showEmojiIndicator',
]);

/** 有限数值类型配置键集合 */
const NUMBER_PROFILE_KEYS = new Set<string>([
  'visual.blur',
  'visual.opacity',
  'visual.brightness',
  'visual.saturate',
  'visual.borderRadius',
  'visual.listRowBorderRadius',
  'motion.durationScale',
  'motion.baseDuration',
  'cursor.width',
]);

/** 枚举类型配置键及其合法值集合 */
const ENUM_PROFILE_KEYS: Readonly<Record<string, ReadonlySet<string>>> = {
  reloadStrategy: new Set(['prompt', 'auto', 'none']),
  'motion.easing': new Set(['smooth', 'bouncy', 'snappy', 'linear']),
  'motion.tabStyle': new Set(['flip', 'scale', 'slide']),
  'theme.mode': new Set(['auto', 'dark', 'light']),
  'cursor.style': new Set(['rainbow', 'solid', 'default']),
};

/** 字符串类型配置键集合（非枚举） */
const STRING_PROFILE_KEYS = new Set<string>([
  'cursor.color',
  'typography.uiFontFamily',
  'typography.hoverFontFamily',
  'typography.keywordHighlightSelector',
  'customCss',
  'customCssPath',
]);

/** 标准 JSON 配置档案结构 */
export interface TeririStyleProfile {
  schemaVersion: number;
  exportedAt: string;
  settings: Record<string, unknown>;
}

/** 导出配置档案选项 */
export interface ExportProfileOptions {
  /** 是否在导出档案中包含本地 customCssPath（默认 false，推荐跨设备共享时排除） */
  includeCustomCssPath?: boolean;
  /** 可选自定义导出时间 ISO 字符串（主要用于测试确定性） */
  exportedAt?: string;
}

/** 导入配置档案选项 */
export interface ImportProfileOptions {
  /** 是否允许从档案中导入本地 customCssPath（默认 false，防止跨设备路径污染） */
  includeCustomCssPath?: boolean;
}

/** 导入前预检结果（用于识别档案版本及是否包含非空外部 CSS 路径） */
export interface ProfileInspectionResult {
  schemaVersion: number;
  exportedAt?: string;
  /** 档案中是否包含非空字符串形式的 customCssPath */
  hasCustomCssPath: boolean;
  /** 若包含非空 customCssPath，则为去除首尾空白后的路径文本 */
  customCssPath?: string;
}

/** 导入校验与清洗后的结果 */
export interface ParsedProfileResult {
  schemaVersion: number;
  exportedAt?: string;
  /** 合并基础配置并经前置校验与 parseConfig 范围钳制后的完整配置对象 */
  config: TeririStyleConfig;
  /** 仅包含与 baseConfig 存在真实差异的扁平合法键值映射，可直接传入 updateSettingsBatch */
  settingsToApply: Record<string, unknown>;
  /** 与 baseConfig 存在真实差异的配置键列表（与 Object.keys(settingsToApply) 一致） */
  changedKeys: string[];
  /** 被忽略的未知键或受保护的本机路径键 */
  ignoredKeys: string[];
  /** 类型或枚举值非法的已知键（已保留 baseConfig 原值，不覆写用户配置） */
  invalidKeys: string[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface ValidatedProfileEnvelope {
  schemaVersion: number;
  exportedAt?: string;
  settings: Record<string, unknown>;
}

function parseProfileEnvelope(rawJson: string): ValidatedProfileEnvelope {
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    throw new Error('配置档案不是有效的 JSON 格式，请检查文件内容是否完整。');
  }

  if (!isPlainRecord(parsedRaw)) {
    throw new Error('配置档案格式无效：顶层结构必须为 JSON 对象。');
  }

  const version = parsedRaw.schemaVersion;
  if (
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version !== PROFILE_SCHEMA_VERSION
  ) {
    throw new Error(
      `不支持的配置档案版本（schemaVersion=${String(version)}），当前仅支持版本 ${PROFILE_SCHEMA_VERSION}。`,
    );
  }

  if (!isPlainRecord(parsedRaw.settings)) {
    throw new Error('配置档案缺少有效的 settings 配置对象。');
  }

  return {
    schemaVersion: version,
    exportedAt:
      typeof parsedRaw.exportedAt === 'string'
        ? parsedRaw.exportedAt
        : undefined,
    settings: parsedRaw.settings,
  };
}

/**
 * 对已知配置键执行前置类型与枚举合法性校验：
 * 避免非法值进入 parseConfig 后被静默回退为 DEFAULT_CONFIG 覆写 baseConfig。
 */
function isValidKnownProfileValue(key: string, value: unknown): boolean {
  if (BOOLEAN_PROFILE_KEYS.has(key)) {
    return typeof value === 'boolean';
  }
  if (NUMBER_PROFILE_KEYS.has(key)) {
    return typeof value === 'number' && Number.isFinite(value);
  }
  const allowedEnum = ENUM_PROFILE_KEYS[key];
  if (allowedEnum) {
    return typeof value === 'string' && allowedEnum.has(value);
  }
  if (STRING_PROFILE_KEYS.has(key)) {
    if (typeof value !== 'string') {
      return false;
    }
    // cursor.color 若为空白字符串会被 parseConfig 回退为 DEFAULT_CONFIG，前置拒绝以保护 baseConfig
    if (key === 'cursor.color') {
      return value.trim().length > 0;
    }
    return true;
  }
  return false;
}

/**
 * 预检 JSON 配置档案结构，判断是否包含非空的外部自定义 CSS 路径。
 */
export function inspectProfileJson(rawJson: string): ProfileInspectionResult {
  const envelope = parseProfileEnvelope(rawJson);
  const rawCssPath = envelope.settings.customCssPath;
  const trimmedCssPath =
    typeof rawCssPath === 'string' ? rawCssPath.trim() : '';

  return {
    schemaVersion: envelope.schemaVersion,
    exportedAt: envelope.exportedAt,
    hasCustomCssPath: trimmedCssPath.length > 0,
    customCssPath: trimmedCssPath.length > 0 ? trimmedCssPath : undefined,
  };
}

/**
 * 将当前生效配置构造为标准 JSON 配置档案对象。
 * 默认排除本机强相关的 workbenchHtmlPath（及可选的 customCssPath）。
 */
export function exportProfile(
  config: TeririStyleConfig,
  options: ExportProfileOptions = {},
): TeririStyleProfile {
  const {
    includeCustomCssPath = false,
    exportedAt = new Date().toISOString(),
  } = options;

  const flat = flattenConfig(config);
  const settings: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(flat)) {
    if (ALWAYS_EXCLUDED_PROFILE_KEYS.has(key)) {
      continue;
    }
    if (!includeCustomCssPath && key === 'customCssPath') {
      continue;
    }
    settings[key] = value;
  }

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    exportedAt,
    settings,
  };
}

/**
 * 将配置序列化为带缩进与末尾换行的标准 JSON 文本。
 */
export function serializeProfile(
  config: TeririStyleConfig,
  options: ExportProfileOptions = {},
): string {
  return `${JSON.stringify(exportProfile(config, options), null, 2)}\n`;
}

/**
 * 解析、校验并清洗标准 JSON 配置档案文本：
 * 1. 严格校验 JSON 语法、顶层对象结构、`schemaVersion` 与 `settings`；
 * 2. 忽略未知字段、原型污染字段及受保护的本机路径（`workbenchHtmlPath`，以及默认情况下的 `customCssPath`）；
 * 3. 在合并前对所有已知配置键执行前置类型与枚举校验，非法值保留 `baseConfig` 原值并记入 `invalidKeys`；
 * 4. 复用 `parseConfig` 完成合法数值的范围钳制与规范化，并仅将与 `baseConfig` 存在真实差异的键放入 `settingsToApply` 与 `changedKeys`。
 */
export function parseProfileJson(
  rawJson: string,
  baseConfig: TeririStyleConfig = DEFAULT_CONFIG,
  options: ImportProfileOptions = {},
): ParsedProfileResult {
  const { includeCustomCssPath = false } = options;
  const envelope = parseProfileEnvelope(rawJson);

  const baseFlat = flattenConfig(baseConfig);
  const knownKeys = new Set(Object.keys(baseFlat));
  const acceptedRaw: Record<string, unknown> = {};
  const ignoredKeys: string[] = [];
  const invalidKeys: string[] = [];

  for (const [key, value] of Object.entries(envelope.settings)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      ignoredKeys.push(key);
      continue;
    }
    if (ALWAYS_EXCLUDED_PROFILE_KEYS.has(key)) {
      ignoredKeys.push(key);
      continue;
    }
    if (!includeCustomCssPath && key === 'customCssPath') {
      ignoredKeys.push(key);
      continue;
    }
    if (!knownKeys.has(key)) {
      ignoredKeys.push(key);
      continue;
    }
    if (!isValidKnownProfileValue(key, value)) {
      invalidKeys.push(key);
      continue;
    }
    acceptedRaw[key] = value;
  }

  if (Object.keys(acceptedRaw).length === 0 && invalidKeys.length === 0) {
    throw new Error(
      `配置档案中未包含任何可导入的有效 ${BRAND_SHORT_NAME} 配置项。`,
    );
  }

  const mergedRaw: Record<string, unknown> = {
    ...baseFlat,
    ...acceptedRaw,
  };
  const sanitizedConfig = parseConfig(createMapConfigReader(mergedRaw));
  const sanitizedFlat = flattenConfig(sanitizedConfig);

  const settingsToApply: Record<string, unknown> = {};
  const changedKeys: string[] = [];
  for (const key of Object.keys(acceptedRaw)) {
    const nextValue = sanitizedFlat[key];
    if (nextValue !== baseFlat[key]) {
      settingsToApply[key] = nextValue;
      changedKeys.push(key);
    }
  }

  return {
    schemaVersion: envelope.schemaVersion,
    exportedAt: envelope.exportedAt,
    config: sanitizedConfig,
    settingsToApply,
    changedKeys,
    ignoredKeys,
    invalidKeys,
  };
}
