import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { createMapConfigReader, parseConfig } from '../src/config/parser';
import {
  exportProfile,
  parseProfileJson,
  PROFILE_SCHEMA_VERSION,
  serializeProfile,
} from '../src/config/profile';

describe('标准 JSON 配置档案导出与导入校验（config/profile）', () => {
  it('导出档案应包含 schemaVersion、exportedAt 与全部有效设置，默认排除 workbenchHtmlPath 与 customCssPath', () => {
    const config = parseConfig(
      createMapConfigReader({
        workbenchHtmlPath: '/Applications/VSCode/workbench.html',
        customCssPath: '~/my-extra.css',
        customCss: '.demo { opacity: 0.8; }',
        'visual.blur': 18,
        'modules.panel': false,
      }),
    );

    const profile = exportProfile(config, {
      exportedAt: '2026-12-28T00:00:00.000Z',
    });

    assert.equal(profile.schemaVersion, PROFILE_SCHEMA_VERSION);
    assert.equal(profile.exportedAt, '2026-12-28T00:00:00.000Z');
    assert.equal(profile.settings['visual.blur'], 18);
    assert.equal(profile.settings['modules.panel'], false);
    assert.equal(profile.settings.customCss, '.demo { opacity: 0.8; }');
    assert.equal(
      Object.prototype.hasOwnProperty.call(profile.settings, 'workbenchHtmlPath'),
      false,
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(profile.settings, 'customCssPath'),
      false,
    );

    // 显式开启 includeCustomCssPath 时应包含 customCssPath，但仍排除 workbenchHtmlPath
    const withCssPath = exportProfile(config, { includeCustomCssPath: true });
    assert.equal(withCssPath.settings.customCssPath, '~/my-extra.css');
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        withCssPath.settings,
        'workbenchHtmlPath',
      ),
      false,
    );

    const serialized = serializeProfile(config, {
      exportedAt: '2026-12-28T00:00:00.000Z',
    });
    assert.ok(serialized.endsWith('\n'));
    assert.deepEqual(JSON.parse(serialized), profile);
  });

  it('导入合法 JSON 档案应还原全部参数、自动钳制越界数值并过滤未知键与受保护本机路径', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-28T00:00:00.000Z',
      settings: {
        'visual.blur': 999,
        'visual.opacity': -2,
        'motion.easing': 'invalid-curve',
        'motion.tabStyle': 'scale',
        'modules.panel': false,
        'modules.auxiliaryBar': false,
        'modules.dialogs': true,
        workbenchHtmlPath: '/malicious/path/workbench.html',
        customCssPath: '/other-machine/local.css',
        unknownField: 'should-be-ignored',
        constructor: { polluted: true },
      },
    });

    const parsed = parseProfileJson(raw, DEFAULT_CONFIG);
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.settingsToApply['visual.blur'], 40);
    assert.equal(parsed.settingsToApply['visual.opacity'], 0);
    assert.equal(parsed.settingsToApply['motion.easing'], DEFAULT_CONFIG.motion.easing);
    assert.equal(parsed.settingsToApply['motion.tabStyle'], 'scale');
    assert.equal(parsed.settingsToApply['modules.panel'], false);
    assert.equal(parsed.settingsToApply['modules.auxiliaryBar'], false);
    assert.equal(parsed.settingsToApply['modules.dialogs'], true);

    assert.equal(
      Object.prototype.hasOwnProperty.call(
        parsed.settingsToApply,
        'workbenchHtmlPath',
      ),
      false,
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        parsed.settingsToApply,
        'customCssPath',
      ),
      false,
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        parsed.settingsToApply,
        'unknownField',
      ),
      false,
    );
    assert.ok(parsed.ignoredKeys.includes('workbenchHtmlPath'));
    assert.ok(parsed.ignoredKeys.includes('customCssPath'));
    assert.ok(parsed.ignoredKeys.includes('unknownField'));
    assert.ok(parsed.ignoredKeys.includes('constructor'));

    // 显式允许导入 customCssPath 时仅放行 customCssPath，workbenchHtmlPath 仍保持严格保护
    const allowCssPath = parseProfileJson(raw, DEFAULT_CONFIG, {
      includeCustomCssPath: true,
    });
    assert.equal(
      allowCssPath.settingsToApply.customCssPath,
      '/other-machine/local.css',
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        allowCssPath.settingsToApply,
        'workbenchHtmlPath',
      ),
      false,
    );
  });

  it('应对非法 JSON、错误版本、缺失 settings 与空有效配置抛出清晰中文错误', () => {
    assert.throws(
      () => parseProfileJson('{ broken json'),
      /不是有效的 JSON 格式/,
    );
    assert.throws(
      () => parseProfileJson('[]'),
      /顶层结构必须为 JSON 对象/,
    );
    assert.throws(
      () => parseProfileJson(JSON.stringify({ schemaVersion: 99, settings: {} })),
      /不支持的配置档案版本/,
    );
    assert.throws(
      () => parseProfileJson(JSON.stringify({ schemaVersion: 1 })),
      /缺少有效的 settings/,
    );
    assert.throws(
      () =>
        parseProfileJson(
          JSON.stringify({
            schemaVersion: 1,
            settings: { workbenchHtmlPath: '/x', unknown: 1 },
          }),
        ),
      /未包含任何可导入的有效 teririStyle 配置项/,
    );
  });
});
