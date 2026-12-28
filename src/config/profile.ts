import { TeririStyleConfig } from '../types';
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

/** 导入校验与清洗后的结果 */
export interface ParsedProfileResult {
  schemaVersion: number;
  exportedAt?: string;
  /** 合并基础配置并经 parseConfig 校验与范围钳制后的完整配置对象 */
  config: TeririStyleConfig;
  /** 可直接传入 updateSettingsBatch 批量写入的扁平合法键值映射 */
  settingsToApply: Record<string, unknown>;
  /** 被忽略的未知键或受保护的本机路径键 */
  ignoredKeys: string[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
 * 3. 复用 `parseConfig` 完成全部字段的类型检查、枚举校验与数值范围钳制。
 */
export function parseProfileJson(
  rawJson: string,
  baseConfig: TeririStyleConfig = DEFAULT_CONFIG,
  options: ImportProfileOptions = {},
): ParsedProfileResult {
  const { includeCustomCssPath = false } = options;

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

  const knownKeys = new Set(Object.keys(flattenConfig(DEFAULT_CONFIG)));
  const acceptedRaw: Record<string, unknown> = {};
  const ignoredKeys: string[] = [];

  for (const [key, value] of Object.entries(parsedRaw.settings)) {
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
    acceptedRaw[key] = value;
  }

  if (Object.keys(acceptedRaw).length === 0) {
    throw new Error('配置档案中未包含任何可导入的有效 teririStyle 配置项。');
  }

  const mergedRaw: Record<string, unknown> = {
    ...flattenConfig(baseConfig),
    ...acceptedRaw,
  };
  const sanitizedConfig = parseConfig(createMapConfigReader(mergedRaw));
  const sanitizedFlat = flattenConfig(sanitizedConfig);

  const settingsToApply: Record<string, unknown> = {};
  for (const key of Object.keys(acceptedRaw)) {
    settingsToApply[key] = sanitizedFlat[key];
  }

  return {
    schemaVersion: version,
    exportedAt:
      typeof parsedRaw.exportedAt === 'string'
        ? parsedRaw.exportedAt
        : undefined,
    config: sanitizedConfig,
    settingsToApply,
    ignoredKeys,
  };
}
