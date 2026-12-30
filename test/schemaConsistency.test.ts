import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_SECTION } from '../src/constants';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { createMapConfigReader, parseConfig } from '../src/config/parser';
import {
  applyPresetToConfig,
  countEnabledModules,
  flattenConfig,
  MODULE_METADATA,
  STYLE_PRESETS,
} from '../src/config/presets';
import { THEME_MODE_OPTIONS } from '../src/ui/copy';

const REPO_ROOT = path.resolve(__dirname, '../..');

interface PackageJsonPropertySchema {
  type?: string;
  scope?: string;
  default?: unknown;
  enum?: unknown[];
  enumDescriptions?: string[];
  description?: string;
  minimum?: number;
  maximum?: number;
}

interface PackageJsonCommand {
  command: string;
  title: string;
  category?: string;
}

interface PackageJsonConfigGroup {
  id: string;
  properties: Record<string, PackageJsonPropertySchema>;
}

interface PackageJsonManifest {
  contributes: {
    commands: PackageJsonCommand[];
    configuration: PackageJsonConfigGroup[];
  };
}

function loadPackageManifest(): PackageJsonManifest {
  const pkgPath = path.join(REPO_ROOT, 'package.json');
  return JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as PackageJsonManifest;
}

function loadPackageConfigSchemas(): Record<string, PackageJsonPropertySchema> {
  const pkg = loadPackageManifest();

  const result: Record<string, PackageJsonPropertySchema> = {};
  const prefix = `${CONFIG_SECTION}.`;
  for (const group of pkg.contributes.configuration) {
    for (const [fullKey, schema] of Object.entries(group.properties)) {
      assert.ok(
        fullKey.startsWith(prefix),
        `配置项 ${fullKey} 必须使用统一前缀 ${prefix}`,
      );
      const shortKey = fullKey.slice(prefix.length);
      assert.equal(
        Object.prototype.hasOwnProperty.call(result, shortKey),
        false,
        `配置项 ${fullKey} 在 package.json 中重复定义`,
      );
      result[shortKey] = schema;
    }
  }
  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface ReadmeConfigRow {
  readonly shortKey: string;
  readonly defaultValue: unknown;
  readonly description: string;
}

function parseReadmeDefaultLiteral(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === 'true') {
    return true;
  }
  if (trimmed === 'false') {
    return false;
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

function parseReadmeConfigTable(readme: string): Map<string, ReadmeConfigRow> {
  const sectionStart = readme.indexOf('## 完整配置项说明');
  const sectionEnd = readme.indexOf('### 7. 配置项与模块开关依赖关系');
  assert.ok(
    sectionStart >= 0 && sectionEnd > sectionStart,
    'README.md 应包含“完整配置项说明”与“配置项与模块开关依赖关系”章节',
  );

  const section = readme.slice(sectionStart, sectionEnd);
  const rows = new Map<string, ReadmeConfigRow>();
  const rowPattern =
    /^\|\s*`teririStyle\.([^`]+)`\s*\|\s*(.+?)\s*\|\s*`([^`]*)`\s*\|\s*(.+?)\s*\|$/;

  for (const line of section.split(/\r?\n/)) {
    const match = rowPattern.exec(line.trim());
    if (!match) {
      continue;
    }
    const [, shortKey, , rawDefault, description] = match;
    assert.equal(
      rows.has(shortKey),
      false,
      `README.md 配置表中重复出现配置项：teririStyle.${shortKey}`,
    );
    rows.set(shortKey, {
      shortKey,
      defaultValue: parseReadmeDefaultLiteral(rawDefault),
      description,
    });
  }

  return rows;
}

function parseReadmeCommandTable(readme: string): Map<string, string> {
  const sectionStart = readme.indexOf('## 命令一览');
  const sectionEnd = readme.indexOf('## 完整配置项说明');
  assert.ok(
    sectionStart >= 0 && sectionEnd > sectionStart,
    'README.md 应包含“命令一览”章节',
  );

  const section = readme.slice(sectionStart, sectionEnd);
  const commands = new Map<string, string>();
  const rowPattern = /^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*(.+?)\s*\|$/;

  for (const line of section.split(/\r?\n/)) {
    const match = rowPattern.exec(line.trim());
    if (!match) {
      continue;
    }
    const [, commandId, displayName] = match;
    assert.equal(
      commands.has(commandId),
      false,
      `README.md 命令表中重复出现命令：${commandId}`,
    );
    commands.set(commandId, displayName);
  }

  return commands;
}

describe('配置 Schema 双向一致性（package.json <-> DEFAULT_CONFIG & parseConfig）', () => {
  it('package.json 与 DEFAULT_CONFIG 的配置键名、默认值及应用级作用域应完全一致', () => {
    const schemas = loadPackageConfigSchemas();
    const flatDefaults = flattenConfig(DEFAULT_CONFIG);

    const pkgKeys = Object.keys(schemas).sort();
    const defaultKeys = Object.keys(flatDefaults).sort();
    assert.deepEqual(
      pkgKeys,
      defaultKeys,
      'package.json 与 DEFAULT_CONFIG 的配置键集合不一致',
    );

    for (const key of pkgKeys) {
      const schema = schemas[key];
      assert.equal(
        schema.scope,
        'application',
        `配置项 ${CONFIG_SECTION}.${key} 必须声明 "scope": "application"`,
      );
      assert.deepEqual(
        schema.default,
        flatDefaults[key],
        `配置项 ${CONFIG_SECTION}.${key} 的 package.json 默认值与 DEFAULT_CONFIG 不一致`,
      );
    }
  });

  it('package.json 中的枚举选项与数值范围应与 parseConfig 校验逻辑保持一致', () => {
    const schemas = loadPackageConfigSchemas();

    for (const [key, schema] of Object.entries(schemas)) {
      if (Array.isArray(schema.enum)) {
        for (const option of schema.enum) {
          const parsed = flattenConfig(
            parseConfig(createMapConfigReader({ [key]: option })),
          );
          assert.equal(
            parsed[key],
            option,
            `枚举配置 ${key} 的合法选项 ${String(option)} 未被 parseConfig 接受`,
          );
        }
      }

      if (
        schema.type === 'number' &&
        typeof schema.minimum === 'number' &&
        typeof schema.maximum === 'number'
      ) {
        const belowMin = flattenConfig(
          parseConfig(createMapConfigReader({ [key]: schema.minimum - 100 })),
        );
        assert.equal(
          belowMin[key],
          schema.minimum,
          `数值配置 ${key} 的下限裁剪值与 package.json minimum (${schema.minimum}) 不一致`,
        );

        const aboveMax = flattenConfig(
          parseConfig(createMapConfigReader({ [key]: schema.maximum + 100 })),
        );
        assert.equal(
          aboveMax[key],
          schema.maximum,
          `数值配置 ${key} 的上限裁剪值与 package.json maximum (${schema.maximum}) 不一致`,
        );
      }
    }
  });
});

describe('文档、更新日志与清单元数据一致性防回归（package.json <-> presets / copy / README / CHANGELOG）', () => {
  it('配置项总数（43 项）与 15 个独立模块键应在 package.json 与 MODULE_METADATA 间严格对齐', () => {
    const schemas = loadPackageConfigSchemas();
    const allKeys = Object.keys(schemas);
    const moduleKeysInPkg = allKeys
      .filter((key) => key.startsWith('modules.'))
      .sort();
    const moduleKeysInMeta = MODULE_METADATA.map((item) => item.configKey).sort();

    assert.equal(allKeys.length, 43, 'package.json 中 teririStyle.* 配置总数应为 43 项');
    assert.equal(MODULE_METADATA.length, 15, 'MODULE_METADATA 应包含 15 个独立模块');
    assert.deepEqual(
      moduleKeysInPkg,
      moduleKeysInMeta,
      'package.json 中的 modules.* 键集合与 MODULE_METADATA 不一致',
    );
  });

  it('theme.mode 的 package.json enumDescriptions 应与 copy.ts 的 THEME_MODE_OPTIONS 关键语义保持同步', () => {
    const schemas = loadPackageConfigSchemas();
    const themeSchema = schemas['theme.mode'];

    assert.deepEqual(
      themeSchema.enum,
      THEME_MODE_OPTIONS.map((item) => item.value),
      'theme.mode 枚举值应与 THEME_MODE_OPTIONS 一致',
    );
    assert.equal(
      themeSchema.enumDescriptions?.length,
      THEME_MODE_OPTIONS.length,
      'theme.mode enumDescriptions 数量应与枚举值一致',
    );

    const [autoDesc, darkDesc, lightDesc] = themeSchema.enumDescriptions ?? [];
    assert.match(autoDesc, /高对比度/, 'auto 枚举说明应明确提及高对比度主题');
    assert.match(autoDesc, /实时/, 'auto 枚举说明应明确提及实时切换');
    assert.match(darkDesc, /高对比度.*降级保护/, 'dark 枚举说明应明确提及高对比度降级保护');
    assert.match(lightDesc, /高对比度.*降级保护/, 'light 枚举说明应明确提及高对比度降级保护');
  });

  it('package.json 与 MODULE_METADATA 应消除已移除规则漂移并确保悬停提示框唯一归属 commandPalette', () => {
    const schemas = loadPackageConfigSchemas();
    const metaByKey = new Map(MODULE_METADATA.map((item) => [item.key, item]));

    const glassPkgDesc = schemas['modules.glassmorphism'].description ?? '';
    const glassMetaDesc = metaByKey.get('glassmorphism')?.description ?? '';
    assert.doesNotMatch(glassPkgDesc, /四向面板圆角/);
    assert.doesNotMatch(glassMetaDesc, /四向面板圆角/);
    assert.match(glassPkgDesc, /纵横向分屏分割线/);
    assert.match(glassPkgDesc, /半透明输入框/);
    assert.match(glassMetaDesc, /纵横向分屏分割线/);
    assert.match(glassMetaDesc, /半透明输入框/);

    const sidebarPkgDesc = schemas['modules.sidebar'].description ?? '';
    const sidebarMetaDesc = metaByKey.get('sidebar')?.description ?? '';
    assert.doesNotMatch(sidebarPkgDesc, /展开高度平滑过渡/);
    assert.doesNotMatch(sidebarMetaDesc, /展开高度平滑过渡/);

    const editorPkgDesc = schemas['modules.editor'].description ?? '';
    const editorMetaDesc = metaByKey.get('editor')?.description ?? '';
    assert.doesNotMatch(editorPkgDesc, /提示灯泡/);
    assert.doesNotMatch(editorMetaDesc, /提示灯泡/);

    const menusPkgDesc = schemas['modules.menus'].description ?? '';
    const menusMeta = metaByKey.get('menus');
    assert.doesNotMatch(menusPkgDesc, /悬停提示框/);
    assert.doesNotMatch(menusMeta?.label ?? '', /悬停提示框/);
    assert.doesNotMatch(menusMeta?.description ?? '', /悬停提示框/);
    assert.match(menusPkgDesc, /代码操作/);
    assert.match(menusMeta?.description ?? '', /代码操作/);

    const cmdPkgDesc = schemas['modules.commandPalette'].description ?? '';
    const cmdMetaDesc = metaByKey.get('commandPalette')?.description ?? '';
    assert.match(cmdPkgDesc, /悬停提示框/);
    assert.match(cmdPkgDesc, /内联对话浮层/);
    assert.match(cmdPkgDesc, /参数提示/);
    assert.match(cmdPkgDesc, /符号重命名外框/);
    assert.match(cmdPkgDesc, /调试浮动工具栏/);
    assert.match(cmdPkgDesc, /终端简易查找/);
    assert.match(cmdMetaDesc, /悬停提示框/);
    assert.match(cmdMetaDesc, /内联对话浮层/);
    assert.match(cmdMetaDesc, /参数提示/);
    assert.match(cmdMetaDesc, /符号重命名外框/);
    assert.match(cmdMetaDesc, /调试浮动工具栏/);
    assert.match(cmdMetaDesc, /终端简易查找/);

    const autoApplyDesc = schemas.autoApplyOnConfigChange.description ?? '';
    const customCssPathDesc = schemas.customCssPath.description ?? '';
    assert.match(autoApplyDesc, /customCssPath|外部自定义 CSS/);
    assert.match(autoApplyDesc, /600ms/);
    assert.match(customCssPathDesc, /autoApplyOnConfigChange/);
    assert.match(customCssPathDesc, /聚焦窗口/);

    const tabsPkgDesc = schemas['modules.tabs'].description ?? '';
    const tabsMetaDesc = metaByKey.get('tabs')?.description ?? '';
    assert.match(tabsPkgDesc, /flip \/ scale \/ slide/);
    assert.match(tabsPkgDesc, /激活脉冲/);
    assert.match(tabsPkgDesc, /悬停色效/);
    assert.match(tabsMetaDesc, /flip \/ scale \/ slide/);
    assert.match(tabsMetaDesc, /激活脉冲/);
    assert.match(tabsMetaDesc, /悬停色效/);

    const scrollbarPkgDesc = schemas['modules.scrollbar'].description ?? '';
    const scrollbarMetaDesc = metaByKey.get('scrollbar')?.description ?? '';
    assert.match(scrollbarPkgDesc, /水平位移/);
    assert.match(scrollbarMetaDesc, /水平位移/);

    // 5 项条件生效配置的生效前置条件与主题降级说明校验
    assert.match(schemas['cursor.width'].description ?? '', /线形光标/);
    assert.match(schemas['cursor.width'].description ?? '', /高对比度/);
    assert.match(schemas['cursor.glow'].description ?? '', /浅色/);
    assert.match(schemas['cursor.glow'].description ?? '', /高对比度/);
    assert.match(
      schemas['typography.hoverFontFamily'].description ?? '',
      /modules\.commandPalette/,
    );
    assert.match(
      schemas['typography.keywordHighlightSelector'].description ?? '',
      /modules\.editor/,
    );
    assert.match(
      schemas['typography.keywordHighlightSelector'].description ?? '',
      /浅色.*高对比度/,
    );
    assert.match(
      schemas['sidebar.showEmojiIndicator'].description ?? '',
      /modules\.sidebar/,
    );
  });

  it('package.json、MODULE_METADATA 与 README.md 不应回流已移除的过时动效描述', () => {
    const schemas = loadPackageConfigSchemas();
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const forbiddenPatterns: readonly { pattern: RegExp; label: string }[] = [
      { pattern: /新建[、/]移动/, label: '标签页“新建、移动 / 新建/移动”' },
      { pattern: /聚焦放大/, label: '列表“聚焦放大”' },
      { pattern: /高度平滑过渡/, label: '粘性滚动“高度平滑过渡”' },
      { pattern: /贝塞尔曲线移动/, label: '光标“贝塞尔曲线移动”' },
      { pattern: /非线性移动/, label: '浮层/标签页“非线性移动”' },
      { pattern: /查找替换[^\n]*平滑弹出/, label: '查找替换“平滑弹出”' },
    ];

    for (const [key, schema] of Object.entries(schemas)) {
      const desc = schema.description ?? '';
      for (const { pattern, label } of forbiddenPatterns) {
        assert.doesNotMatch(
          desc,
          pattern,
          `package.json 配置项 ${CONFIG_SECTION}.${key} 不应包含过时描述（${label}）`,
        );
      }
    }

    for (const mod of MODULE_METADATA) {
      for (const { pattern, label } of forbiddenPatterns) {
        assert.doesNotMatch(
          mod.description,
          pattern,
          `MODULE_METADATA.${mod.key} 不应包含过时描述（${label}）`,
        );
      }
    }

    for (const { pattern, label } of forbiddenPatterns) {
      assert.doesNotMatch(
        readme,
        pattern,
        `README.md 不应包含过时描述（${label}）`,
      );
    }
  });

  it('STYLE_PRESETS[].detail 与 README.md 预设表中的 X/15 模块计数应与实际启用模块数一致', () => {
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const totalModules = MODULE_METADATA.length;

    for (const preset of STYLE_PRESETS) {
      const resolved = applyPresetToConfig(DEFAULT_CONFIG, preset);
      const enabledCount = countEnabledModules(resolved.modules);
      const expectedRatio = `${enabledCount}/${totalModules}`;

      const detailMatch = /(\d+)\/(\d+)/.exec(preset.detail);
      assert.ok(
        detailMatch,
        `STYLE_PRESETS[${preset.id}].detail 应包含 X/${totalModules} 模块计数`,
      );
      assert.equal(
        `${detailMatch[1]}/${detailMatch[2]}`,
        expectedRatio,
        `STYLE_PRESETS[${preset.id}].detail 模块计数与实际启用数不一致`,
      );

      const presetRowPattern = new RegExp(
        `^\\|\\s*\\*\\*${escapeRegExp(preset.name)}\\*\\*\\s*\\|.+\\b${escapeRegExp(expectedRatio)}\\b`,
        'm',
      );
      assert.match(
        readme,
        presetRowPattern,
        `README.md 预设表中“${preset.name}”应标注准确的模块计数 ${expectedRatio}`,
      );
    }
  });

  it('README.md 配置表默认值/数值范围与命令表（13 条命令）应与 package.json 严格一致', () => {
    const pkg = loadPackageManifest();
    const schemas = loadPackageConfigSchemas();
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');

    const readmeConfigs = parseReadmeConfigTable(readme);
    assert.deepEqual(
      Array.from(readmeConfigs.keys()).sort(),
      Object.keys(schemas).sort(),
      'README.md 配置表中的配置键集合应与 package.json 完全一致',
    );

    for (const [shortKey, schema] of Object.entries(schemas)) {
      const row = readmeConfigs.get(shortKey);
      assert.ok(row, `README.md 配置表缺少配置项：${CONFIG_SECTION}.${shortKey}`);
      assert.deepEqual(
        row.defaultValue,
        schema.default,
        `README.md 配置表 ${CONFIG_SECTION}.${shortKey} 的默认值与 package.json 不一致`,
      );

      if (
        schema.type === 'number' &&
        typeof schema.minimum === 'number' &&
        typeof schema.maximum === 'number'
      ) {
        const rangePattern = new RegExp(
          `(?<!\\d)${escapeRegExp(String(schema.minimum))}[–-]${escapeRegExp(String(schema.maximum))}(?!\\d)`,
        );
        assert.match(
          row.description,
          rangePattern,
          `README.md 配置表 ${CONFIG_SECTION}.${shortKey} 应标注数值范围 ${schema.minimum}–${schema.maximum}`,
        );
      }
    }

    const readmeCommands = parseReadmeCommandTable(readme);
    assert.equal(pkg.contributes.commands.length, 13);
    assert.equal(
      readmeCommands.size,
      pkg.contributes.commands.length,
      'README.md 命令表条目数应与 package.json 13 条命令一致',
    );

    for (const cmd of pkg.contributes.commands) {
      const expectedName = cmd.category
        ? `${cmd.category}: ${cmd.title}`
        : cmd.title;
      assert.equal(
        readmeCommands.get(cmd.command),
        expectedName,
        `README.md 命令表 ${cmd.command} 的完整命令名称与 package.json 不一致`,
      );
    }
  });

  it('README.md 应完整覆盖全部 15 个模块键、43 个配置键、13 个命令与 5 套内置预设', () => {
    const pkg = loadPackageManifest();
    const schemas = loadPackageConfigSchemas();
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');

    for (const shortKey of Object.keys(schemas)) {
      const fullKey = `${CONFIG_SECTION}.${shortKey}`;
      assert.ok(
        readme.includes(`\`${fullKey}\``),
        `README.md 缺少配置项文档：${fullKey}`,
      );
    }

    for (const mod of MODULE_METADATA) {
      const fullKey = `${CONFIG_SECTION}.${mod.configKey}`;
      assert.ok(
        readme.includes(`\`${fullKey}\``),
        `README.md 缺少模块开关文档：${fullKey}`,
      );
    }

    assert.equal(pkg.contributes.commands.length, 13);
    for (const cmd of pkg.contributes.commands) {
      assert.ok(
        readme.includes(`\`${cmd.command}\``),
        `README.md 缺少命令文档：${cmd.command}`,
      );
    }

    assert.equal(STYLE_PRESETS.length, 5);
    for (const preset of STYLE_PRESETS) {
      assert.ok(
        readme.includes(`**${preset.name}**`),
        `README.md 预设表缺少内置预设：${preset.name}`,
      );
    }

    assert.match(readme, /schemaVersion/);
    assert.match(readme, /titleBar\.ts/);
    assert.match(readme, /lint\.test\.ts/);
    assert.doesNotMatch(readme, /提示灯泡/);
  });

  it('CHANGELOG.md 的 Unreleased 章节应清理历史过时表述并包含 PR #8 至 #19 核心里程碑', () => {
    const changelog = fs.readFileSync(
      path.join(REPO_ROOT, 'CHANGELOG.md'),
      'utf8',
    );
    const unreleasedEnd = changelog.indexOf('## [1.0.0]');
    assert.ok(unreleasedEnd > 0, 'CHANGELOG.md 应包含 ## [1.0.0] 分隔章节');
    const unreleased = changelog.slice(0, unreleasedEnd);

    assert.doesNotMatch(unreleased, /\$\(warning\) Teriri: 未注入/);
    assert.doesNotMatch(unreleased, /全部 38 个/);
    assert.doesNotMatch(unreleased, /legacyAssets\.ts.*5 个加载函数/);
    assert.doesNotMatch(unreleased, /保留所有模块化运行时资产/);

    assert.match(unreleased, /PR #19/);
    assert.match(unreleased, /PR #18/);
    assert.match(unreleased, /teririStyle\.modules\.titleBar/);
    assert.match(unreleased, /43 项/);
    assert.match(unreleased, /TypeScript AST/);
    assert.match(unreleased, /unsupportedHost/);
    assert.match(unreleased, /v2 多编辑器/);
  });
});
