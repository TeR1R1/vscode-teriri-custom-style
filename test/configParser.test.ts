import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { createMapConfigReader, parseConfig } from '../src/config/parser';

describe('配置解析器（config/parser）', () => {
  it('空配置应完整回退到默认值', () => {
    const config = parseConfig(createMapConfigReader({}));
    assert.deepEqual(config, DEFAULT_CONFIG);
    assert.equal(config.cursor.style, 'solid');
    assert.equal(config.cursor.width, 2);
    assert.equal(config.cursor.glow, false);
    assert.equal(config.typography.hoverFontFamily, '');
  });

  it('应正确解析扁平与嵌套形式的有效配置项', () => {
    const config = parseConfig(
      createMapConfigReader({
        enabled: false,
        reloadStrategy: 'auto',
        workbenchHtmlPath: '  /opt/code/workbench.html  ',
        autoApplyOnConfigChange: false,
        'ui.showStatusBar': false,
        'modules.sidebar': false,
        'modules.tabs': false,
        'modules.panel': false,
        'modules.auxiliaryBar': false,
        'modules.dialogs': false,
        'visual.blur': 20,
        'visual.opacity': 0.5,
        'visual.brightness': 140,
        'visual.saturate': 160,
        'visual.borderRadius': 16,
        'visual.listRowBorderRadius': 8,
        'motion.enabled': false,
        'motion.durationScale': 1.5,
        'motion.baseDuration': 400,
        'motion.easing': 'bouncy',
        'motion.tabStyle': 'scale',
        'motion.respectReducedMotion': false,
        'theme.mode': 'light',
        'cursor.style': 'solid',
        'cursor.width': 5,
        'cursor.glow': false,
        'cursor.color': '#ff66cc',
        'typography.uiFontFamily': '"HarmonyOS Sans SC", sans-serif',
        'typography.hoverFontFamily': '"Fira Code", monospace',
        'typography.keywordHighlightSelector': 'span.mtk4',
        'sidebar.showEmojiIndicator': true,
        customCss: '.my-class { color: red; }',
        customCssPath: '~/custom.css',
      }),
    );

    assert.equal(config.enabled, false);
    assert.equal(config.reloadStrategy, 'auto');
    assert.equal(config.workbenchHtmlPath, '/opt/code/workbench.html');
    assert.equal(config.autoApplyOnConfigChange, false);
    assert.equal(config.ui.showStatusBar, false);
    assert.equal(config.modules.sidebar, false);
    assert.equal(config.modules.tabs, false);
    assert.equal(config.modules.panel, false);
    assert.equal(config.modules.auxiliaryBar, false);
    assert.equal(config.modules.dialogs, false);
    assert.equal(config.modules.editor, true);
    assert.equal(config.visual.blur, 20);
    assert.equal(config.visual.opacity, 0.5);
    assert.equal(config.visual.brightness, 140);
    assert.equal(config.visual.saturate, 160);
    assert.equal(config.visual.borderRadius, 16);
    assert.equal(config.visual.listRowBorderRadius, 8);
    assert.equal(config.motion.enabled, false);
    assert.equal(config.motion.durationScale, 1.5);
    assert.equal(config.motion.baseDuration, 400);
    assert.equal(config.motion.easing, 'bouncy');
    assert.equal(config.motion.tabStyle, 'scale');
    assert.equal(config.motion.respectReducedMotion, false);
    assert.equal(config.theme.mode, 'light');
    assert.equal(config.cursor.style, 'solid');
    assert.equal(config.cursor.width, 5);
    assert.equal(config.cursor.glow, false);
    assert.equal(config.cursor.color, '#ff66cc');
    assert.equal(config.typography.uiFontFamily, '"HarmonyOS Sans SC", sans-serif');
    assert.equal(config.typography.hoverFontFamily, '"Fira Code", monospace');
    assert.equal(config.typography.keywordHighlightSelector, 'span.mtk4');
    assert.equal(config.sidebar.showEmojiIndicator, true);
    assert.equal(config.customCss, '.my-class { color: red; }');
    assert.equal(config.customCssPath, '~/custom.css');
  });

  it('应对越界数值进行安全钳制，对非法枚举与非有限数值回退默认值', () => {
    const config = parseConfig(
      createMapConfigReader({
        reloadStrategy: 'invalid-strategy',
        'visual.blur': 999,
        'visual.opacity': -0.5,
        'visual.brightness': 10,
        'visual.saturate': 500,
        'visual.borderRadius': -8,
        'visual.listRowBorderRadius': Number.NaN,
        'motion.durationScale': 0.01,
        'motion.baseDuration': 5000,
        'motion.easing': 'unknown',
        'motion.tabStyle': 'zoom',
        'theme.mode': 'sepia',
        'cursor.style': 'neon',
        'cursor.width': 99,
        'cursor.color': '   ',
      }),
    );

    assert.equal(config.reloadStrategy, DEFAULT_CONFIG.reloadStrategy);
    assert.equal(config.visual.blur, 40);
    assert.equal(config.visual.opacity, 0);
    assert.equal(config.visual.brightness, 50);
    assert.equal(config.visual.saturate, 250);
    assert.equal(config.visual.borderRadius, 0);
    assert.equal(config.visual.listRowBorderRadius, DEFAULT_CONFIG.visual.listRowBorderRadius);
    assert.equal(config.motion.durationScale, 0.2);
    assert.equal(config.motion.baseDuration, 1000);
    assert.equal(config.motion.easing, DEFAULT_CONFIG.motion.easing);
    assert.equal(config.motion.tabStyle, DEFAULT_CONFIG.motion.tabStyle);
    assert.equal(config.theme.mode, DEFAULT_CONFIG.theme.mode);
    assert.equal(config.cursor.style, DEFAULT_CONFIG.cursor.style);
    assert.equal(config.cursor.width, 8);
    assert.equal(config.cursor.color, DEFAULT_CONFIG.cursor.color);
  });
});
