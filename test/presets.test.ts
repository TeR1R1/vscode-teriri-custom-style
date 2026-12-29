import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import {
  applyPresetToConfig,
  countEnabledModules,
  detectMatchingPreset,
  getPresetById,
  getResettableConfigKeys,
  MODULE_METADATA,
  STYLE_PRESETS,
} from '../src/config/presets';
import { generateCss } from '../src/styles/generator';

describe('预设方案与模块元数据（config/presets）', () => {
  it('应包含 5 套内置预设且 ID 唯一、中文信息完整', () => {
    assert.equal(STYLE_PRESETS.length, 5);
    const ids = new Set(STYLE_PRESETS.map((p) => p.id));
    assert.equal(ids.size, STYLE_PRESETS.length);

    for (const preset of STYLE_PRESETS) {
      assert.ok(preset.name.length > 0);
      assert.ok(preset.summary.length > 0);
      assert.ok(preset.detail.length > 0);
      assert.ok(Object.keys(preset.values).length > 0);
    }
  });

  it('MODULE_METADATA 应完整覆盖全部 15 个模块键', () => {
    const configKeys = Object.keys(DEFAULT_CONFIG.modules).sort();
    const metaKeys = MODULE_METADATA.map((m) => m.key).sort();
    assert.deepEqual(metaKeys, configKeys);
    assert.equal(MODULE_METADATA.length, 15);
    assert.equal(DEFAULT_CONFIG.modules.panel, true);
    assert.equal(DEFAULT_CONFIG.modules.auxiliaryBar, true);
    assert.equal(DEFAULT_CONFIG.modules.dialogs, true);
    assert.equal(DEFAULT_CONFIG.modules.titleBar, true);
    assert.equal(DEFAULT_CONFIG.modules.windowTransition, false);
    assert.equal(DEFAULT_CONFIG.sidebar.showEmojiIndicator, false);
    assert.equal(countEnabledModules(DEFAULT_CONFIG.modules), 14);
  });

  it('应用任意预设后应能被 detectMatchingPreset 精确识别，且生成的 CSS 合法非空', () => {
    for (const preset of STYLE_PRESETS) {
      const applied = applyPresetToConfig(DEFAULT_CONFIG, preset);
      const detected = detectMatchingPreset(applied);
      assert.equal(detected?.id, preset.id);

      const generated = generateCss(applied);
      assert.ok(generated.css.length > 0);
    }
  });

  it('静态无动效预设应关闭 motion.enabled，轻量极速预设应减少启用模块数', () => {
    const staticPreset = getPresetById('static');
    assert.ok(staticPreset);
    const staticConfig = applyPresetToConfig(DEFAULT_CONFIG, staticPreset);
    assert.equal(staticConfig.motion.enabled, false);

    const lightPreset = getPresetById('lightweight');
    assert.ok(lightPreset);
    const lightConfig = applyPresetToConfig(DEFAULT_CONFIG, lightPreset);
    assert.ok(countEnabledModules(lightConfig.modules) < 15);
    assert.equal(lightConfig.modules.panel, false);
    assert.equal(lightConfig.modules.auxiliaryBar, false);
    assert.equal(lightConfig.modules.dialogs, true);
    assert.equal(lightConfig.modules.titleBar, true);
    assert.ok(lightConfig.motion.durationScale < 1);
  });

  it('修改关键视觉参数后 detectMatchingPreset 应返回 undefined（自定义配置）', () => {
    const customConfig = {
      ...DEFAULT_CONFIG,
      visual: { ...DEFAULT_CONFIG.visual, blur: 31 },
    };
    assert.equal(detectMatchingPreset(customConfig), undefined);
  });

  it('getResettableConfigKeys 应包含核心配置项与新增交互配置项，且显式排除 workbenchHtmlPath', () => {
    const keys = getResettableConfigKeys();
    assert.ok(keys.includes('enabled'));
    assert.ok(keys.includes('autoApplyOnConfigChange'));
    assert.ok(keys.includes('ui.showStatusBar'));
    assert.ok(keys.includes('visual.blur'));
    assert.ok(keys.includes('motion.tabStyle'));
    assert.ok(keys.includes('modules.glassmorphism'));
    assert.ok(keys.includes('modules.panel'));
    assert.ok(keys.includes('modules.auxiliaryBar'));
    assert.ok(keys.includes('modules.dialogs'));
    assert.ok(keys.includes('modules.titleBar'));
    assert.ok(keys.includes('sidebar.showEmojiIndicator'));
    assert.ok(!keys.includes('workbenchHtmlPath'));
  });

  it('balanced 与 ultra-glass 预设应默认关闭 windowTransition，vivid-classic 应开启 windowTransition、侧边栏 Emoji 与彩虹光晕光标', () => {
    assert.equal(detectMatchingPreset(DEFAULT_CONFIG)?.id, 'balanced');

    const balanced = getPresetById('balanced');
    const ultraGlass = getPresetById('ultra-glass');
    const vividClassic = getPresetById('vivid-classic');
    assert.ok(balanced && ultraGlass && vividClassic);

    const balancedConfig = applyPresetToConfig(DEFAULT_CONFIG, balanced);
    const ultraGlassConfig = applyPresetToConfig(DEFAULT_CONFIG, ultraGlass);
    const vividConfig = applyPresetToConfig(DEFAULT_CONFIG, vividClassic);

    assert.equal(balancedConfig.modules.windowTransition, false);
    assert.equal(balancedConfig.sidebar.showEmojiIndicator, false);
    assert.equal(balancedConfig.cursor.style, 'solid');
    assert.equal(balancedConfig.cursor.width, 2);
    assert.equal(balancedConfig.cursor.glow, false);
    assert.equal(ultraGlassConfig.modules.windowTransition, false);
    assert.equal(ultraGlassConfig.sidebar.showEmojiIndicator, false);
    assert.equal(vividConfig.modules.windowTransition, true);
    assert.equal(vividConfig.sidebar.showEmojiIndicator, true);
    assert.equal(vividConfig.cursor.style, 'rainbow');
    assert.equal(vividConfig.cursor.width, 4);
    assert.equal(vividConfig.cursor.glow, true);
  });
});
