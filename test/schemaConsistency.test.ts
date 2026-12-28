import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_SECTION } from '../src/constants';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { createMapConfigReader, parseConfig } from '../src/config/parser';
import { flattenConfig } from '../src/config/presets';
import { resolveAssetsRoot } from '../src/styles/legacyAssets';

interface PackageJsonPropertySchema {
  type?: string;
  scope?: string;
  default?: unknown;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
}

interface PackageJsonConfigGroup {
  id: string;
  properties: Record<string, PackageJsonPropertySchema>;
}

function loadPackageConfigSchemas(): Record<string, PackageJsonPropertySchema> {
  const repoRoot = resolveAssetsRoot();
  const pkgPath = path.join(repoRoot, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    contributes: { configuration: PackageJsonConfigGroup[] };
  };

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
