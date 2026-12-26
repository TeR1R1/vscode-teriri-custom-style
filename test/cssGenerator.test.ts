import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createMapConfigReader, parseConfig } from '../src/config/parser';
import { generateCss } from '../src/styles/generator';

const REPO_ROOT = path.resolve(__dirname, '../..');

describe('样式生成器（styles/generator）', () => {
  it('全局总开关关闭时应返回空 CSS', () => {
    const config = parseConfig(createMapConfigReader({ enabled: false }));
    const result = generateCss(config, { assetsRoot: REPO_ROOT });
    assert.equal(result.css, '');
    assert.deepEqual(result.enabledModules, []);
    assert.deepEqual(result.warnings, []);
  });

  it('默认配置应注入完整 CSS 变量、自动主题适配与全部默认模块并复用旧资产', () => {
    const config = parseConfig(createMapConfigReader({}));
    const result = generateCss(config, { assetsRoot: REPO_ROOT });

    assert.match(result.css, /--teriri-blur:\s*12px;/);
    assert.match(result.css, /--teriri-opacity:\s*0\.2;/);
    assert.match(result.css, /--teriri-brightness:\s*120%;/);
    assert.match(result.css, /--teriri-saturate:\s*120%;/);
    assert.match(result.css, /--teriri-radius:\s*12px;/);
    assert.match(result.css, /--teriri-duration-base:\s*300ms;/);
    assert.match(result.css, /\.monaco-workbench\.vs,/);
    assert.match(result.css, /\.monaco-workbench\.vs-dark,/);
    // 复用 Animate/Tabs/index-flip.css 与 Animate/Scrolling 与 Animate/Misc
    assert.match(result.css, /@keyframes openTab1/);
    assert.match(result.css, /@keyframes scrollingAnimation4/);
    assert.match(result.css, /transition-property:\s*top, left, width, height;/);
    // 减弱动态效果无障碍媒体查询
    assert.match(result.css, /@media \(prefers-reduced-motion: reduce\)/);
    assert.ok(result.enabledModules.includes('glassmorphism'));
    assert.ok(result.enabledModules.includes('tabs'));
    assert.ok(result.enabledModules.includes('windowTransition'));
    assert.ok(result.enabledModules.includes('cursor'));
  });

  it('按模块关闭开关时应精确剔除对应模块样式', () => {
    const config = parseConfig(
      createMapConfigReader({
        'modules.sidebar': false,
        'modules.notifications': false,
        'modules.menus': false,
        'modules.windowTransition': false,
        'cursor.style': 'default',
      }),
    );
    const result = generateCss(config, { assetsRoot: REPO_ROOT });

    assert.ok(!result.enabledModules.includes('sidebar'));
    assert.ok(!result.enabledModules.includes('notifications'));
    assert.ok(!result.enabledModules.includes('menus'));
    assert.ok(!result.enabledModules.includes('windowTransition'));
    assert.ok(!result.enabledModules.includes('cursor'));
    assert.doesNotMatch(result.css, /模块：侧边栏与资源管理器/);
    assert.doesNotMatch(result.css, /模块：通知中心/);
    assert.doesNotMatch(result.css, /模块：菜单与上下文浮层/);
    assert.doesNotMatch(result.css, /模块：光标个性化/);
  });

  it('关闭动效总开关后应保留静态样式并禁用所有关键帧动画', () => {
    const config = parseConfig(
      createMapConfigReader({
        'motion.enabled': false,
      }),
    );
    const result = generateCss(config, { assetsRoot: REPO_ROOT });

    assert.match(result.css, /backdrop-filter:\s*var\(--teriri-backdrop\)/);
    assert.doesNotMatch(result.css, /@keyframes teririFadeBigIn/);
    assert.doesNotMatch(result.css, /@keyframes openTab1/);
    assert.doesNotMatch(result.css, /@media \(prefers-reduced-motion: reduce\)/);
  });

  it('应支持切换标签页动效风格、自定义光标单色与 UI 字体', () => {
    const config = parseConfig(
      createMapConfigReader({
        'motion.tabStyle': 'scale',
        'motion.durationScale': 0.5,
        'motion.baseDuration': 400,
        'theme.mode': 'light',
        'cursor.style': 'solid',
        'cursor.width': 4,
        'cursor.color': '#ff3399',
        'cursor.glow': false,
        'typography.uiFontFamily': '"HarmonyOS Sans SC", sans-serif',
      }),
    );
    const result = generateCss(config, { assetsRoot: REPO_ROOT });

    assert.match(result.css, /--teriri-duration-base:\s*200ms;/);
    assert.match(result.css, /animation:\s*openTab2 var\(--teriri-duration-base\)/);
    assert.match(result.css, /width:\s*4px !important;/);
    assert.match(result.css, /background:\s*#ff3399 !important;/);
    assert.doesNotMatch(result.css, /div\.cursor::after/);
    assert.match(result.css, /font-family:\s*"HarmonyOS Sans SC", sans-serif;/);
    assert.doesNotMatch(result.css, /\.monaco-workbench\.vs-dark,/);
  });

  it('应支持追加内联自定义 CSS 与外部自定义 CSS 文件，并对缺失文件返回中文告警', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-css-test-'));
    const customFile = path.join(tmpDir, 'extra.css');
    fs.writeFileSync(customFile, '.custom-file-rule { opacity: 0.9; }', 'utf8');

    try {
      const config = parseConfig(
        createMapConfigReader({
          customCss: '.inline-rule { color: cyan; }',
          customCssPath: customFile,
        }),
      );
      const result = generateCss(config, { assetsRoot: REPO_ROOT });
      assert.match(result.css, /\.custom-file-rule \{ opacity: 0\.9; \}/);
      assert.match(result.css, /\.inline-rule \{ color: cyan; \}/);
      assert.equal(result.warnings.length, 0);

      const missingConfig = parseConfig(
        createMapConfigReader({
          customCssPath: path.join(tmpDir, 'non-existent.css'),
        }),
      );
      const missingResult = generateCss(missingConfig, { assetsRoot: REPO_ROOT });
      assert.equal(missingResult.warnings.length, 1);
      assert.match(missingResult.warnings[0], /未能读取外部自定义 CSS 文件/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
