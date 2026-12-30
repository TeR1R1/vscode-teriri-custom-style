import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { COMMAND_IDS } from '../src/constants';
import { createMapConfigReader, parseConfig } from '../src/config/parser';
import { buildPreviewCssDocument, generateCss } from '../src/styles/generator';
import {
  buildAuxiliaryBarModule,
  buildDialogsModule,
  buildPanelModule,
  buildReducedMotionRule,
  buildTitleBarModule,
  LIST_ROW_EXCLUDED_SELECTORS,
} from '../src/styles/modules';
import {
  sanitizeCssColor,
  sanitizeCssSelector,
  sanitizeFontFamily,
} from '../src/styles/sanitizer';

const REPO_ROOT = path.resolve(__dirname, '../..');

describe('样式生成器（styles/generator）', () => {
  it('全局总开关关闭时应返回空 CSS', () => {
    const config = parseConfig(createMapConfigReader({ enabled: false }));
    const result = generateCss(config, { assetsRoot: REPO_ROOT });
    assert.equal(result.css, '');
    assert.deepEqual(result.enabledModules, []);
    assert.deepEqual(result.extraSections, []);
    assert.deepEqual(result.warnings, []);
  });

  it('默认配置应注入完整 CSS 变量、自动主题适配与全部默认模块（纯模块化零磁盘依赖）', () => {
    const config = parseConfig(createMapConfigReader({}));
    const result = generateCss(config);

    assert.match(result.css, /--teriri-blur:\s*12px;/);
    assert.match(result.css, /--teriri-opacity:\s*0\.2;/);
    assert.match(result.css, /--teriri-brightness:\s*120%;/);
    assert.match(result.css, /--teriri-saturate:\s*120%;/);
    assert.match(result.css, /--teriri-radius:\s*12px;/);
    assert.match(result.css, /--teriri-duration-base:\s*300ms;/);
    assert.match(result.css, /\.monaco-workbench\.vs \{/);
    assert.match(result.css, /\.monaco-workbench\.vs-dark \{/);
    // 纯模块化内置标签页与滚动入场关键帧（windowTransition 默认关闭）
    assert.match(result.css, /@keyframes teririTabFlipIn/);
    assert.match(result.css, /@keyframes teririListRowSlideIn/);
    assert.doesNotMatch(result.css, /@keyframes scrollingAnimation1/);
    assert.doesNotMatch(result.css, /transition-property:\s*top, left, width, height;/);
    // 减弱动态效果无障碍媒体查询
    assert.match(result.css, /@media \(prefers-reduced-motion: reduce\)/);
    assert.ok(result.enabledModules.includes('glassmorphism'));
    assert.ok(result.enabledModules.includes('tabs'));
    assert.ok(result.enabledModules.includes('titleBar'));
    assert.ok(!result.enabledModules.includes('windowTransition'));
    assert.equal(result.enabledModules.length, 14);
    assert.deepEqual(result.extraSections, ['cursor']);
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
    assert.ok(!result.extraSections.includes('cursor'));
    assert.doesNotMatch(result.css, /模块：侧边栏与资源管理器/);
    assert.doesNotMatch(result.css, /模块：通知中心/);
    assert.doesNotMatch(result.css, /模块：菜单与上下文浮层/);
    assert.doesNotMatch(result.css, /模块：光标个性化/);
  });

  it('关闭动效总开关后应保留静态样式并禁用所有关键帧动画（含彩虹光标开启场景）', () => {
    const config = parseConfig(
      createMapConfigReader({
        'motion.enabled': false,
        'cursor.style': 'rainbow',
        'cursor.glow': true,
      }),
    );
    const result = generateCss(config);

    assert.match(result.css, /backdrop-filter:\s*var\(--teriri-backdrop-elevated\)/);
    assert.match(result.css, /backdrop-filter:\s*var\(--teriri-backdrop-subtle\)/);
    assert.doesNotMatch(result.css, /@keyframes\b/);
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
    assert.match(result.css, /--teriri-cursor-color:\s*#ff3399;/);
    assert.match(result.css, /animation:\s*teririTabScaleIn var\(--teriri-duration-base\)/);
    assert.match(result.css, /width:\s*4px !important;/);
    assert.match(result.css, /background:\s*var\(--teriri-cursor-color\) !important;/);
    assert.doesNotMatch(result.css, /div\.cursor::after/);
    assert.match(
      result.css,
      /\.monaco-workbench, \.monaco-workbench\.mac, \.monaco-workbench\.windows, \.monaco-workbench\.linux \{\n  font-family: "HarmonyOS Sans SC", sans-serif;\n\}/,
    );
    assert.doesNotMatch(result.css, /\.monaco-editor[^{]*\{[^}]*font-family:/);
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

      const missingPath = path.join(tmpDir, 'non-existent.css');
      const missingConfig = parseConfig(
        createMapConfigReader({
          customCssPath: missingPath,
        }),
      );
      const missingResult = generateCss(missingConfig, { assetsRoot: REPO_ROOT });
      assert.equal(missingResult.warnings.length, 1);
      assert.match(missingResult.warnings[0], /未能读取外部自定义 CSS 文件/);
      assert.equal(
        missingResult.warnings[0].split(missingPath).length - 1,
        1,
        `缺失外部 CSS 告警不应重复拼接文件路径：${missingResult.warnings[0]}`,
      );

      // 相对路径应被明确拦截并输出清晰中文告警
      const relativeConfig = parseConfig(
        createMapConfigReader({
          customCssPath: './relative-extra.css',
        }),
      );
      const relativeResult = generateCss(relativeConfig, { assetsRoot: REPO_ROOT });
      assert.equal(relativeResult.warnings.length, 1);
      assert.match(relativeResult.warnings[0], /必须为绝对路径或以 ~\/ 开头/);

      // 目录路径应被提前拦截，避免抛出原始 EISDIR
      const dirConfig = parseConfig(
        createMapConfigReader({
          customCssPath: tmpDir,
        }),
      );
      const dirResult = generateCss(dirConfig, { assetsRoot: REPO_ROOT });
      assert.equal(dirResult.warnings.length, 1);
      assert.match(dirResult.warnings[0], /指向了目录而非文件/);
      assert.doesNotMatch(dirResult.warnings[0], /EISDIR/);

      // 符号链接指向的外部 CSS 文件应正常读取并追加
      const symlinkFile = path.join(tmpDir, 'symlink-extra.css');
      fs.symlinkSync(customFile, symlinkFile);
      const symlinkConfig = parseConfig(
        createMapConfigReader({
          customCssPath: symlinkFile,
        }),
      );
      const symlinkResult = generateCss(symlinkConfig, { assetsRoot: REPO_ROOT });
      assert.equal(symlinkResult.warnings.length, 0);
      assert.match(symlinkResult.css, /\.custom-file-rule \{ opacity: 0\.9; \}/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('CSS 插值配置清洗应过滤非法注入字符并回退安全默认值', () => {
    assert.equal(sanitizeCssSelector('span.mtk4', 'span.mtk8'), 'span.mtk4');
    assert.equal(sanitizeCssSelector('  ', 'span.mtk8'), '');
    assert.equal(
      sanitizeCssSelector('span.mtk8 { color: red; } </style><script>', 'span.mtk8'),
      'span.mtk8',
    );
    assert.equal(
      sanitizeFontFamily('"JetBrains Mono", monospace', '"Fira Code", monospace'),
      '"JetBrains Mono", monospace',
    );
    assert.equal(
      sanitizeFontFamily('Arial; } body { display: none; }', '"Fira Code", monospace'),
      '"Fira Code", monospace',
    );
    assert.equal(sanitizeCssColor('#00e5ff', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('rgb(0, 229, 255)', '#00e5ff'), 'rgb(0, 229, 255)');
    assert.equal(
      sanitizeCssColor('red; } </style><script>alert(1)</script>', '#00e5ff'),
      '#00e5ff',
    );

    const maliciousConfig = parseConfig(
      createMapConfigReader({
        'cursor.style': 'solid',
        'cursor.color': 'red; } body { display: none; }',
        'typography.uiFontFamily': 'sans-serif; } </style>',
        'typography.hoverFontFamily': 'monospace; } .x { color: red',
        'typography.keywordHighlightSelector': 'span.mtk8 { color: red; }',
      }),
    );
    const result = generateCss(maliciousConfig, { assetsRoot: REPO_ROOT });
    assert.doesNotMatch(result.css, /body\s*\{\s*display:\s*none/);
    assert.doesNotMatch(result.css, /<\/style/i);
    assert.match(result.css, /--teriri-cursor-color:\s*#00e5ff;/);
    assert.match(result.css, /background:\s*var\(--teriri-cursor-color\) !important;/);
    assert.match(result.css, /span\.mtk8 \{/);
    // 非法 hoverFontFamily 清洗后回退为空字符串，不输出硬编码字体
    assert.doesNotMatch(result.css, /JetBrains Mono/);
    assert.doesNotMatch(result.css, /\.monaco-hover:not\(\.hidden\) \{[^}]*font-family:/);
  });

  it('三套标签页动效应在原生 .tabs-container > .tab 上生效、统一 z-index 且彻底清理死类名与冗余关键帧', () => {
    const cases: Array<{
      style: 'flip' | 'scale' | 'slide';
      expectedKeyframe: string;
      unusedKeyframes: string[];
    }> = [
      {
        style: 'flip',
        expectedKeyframe: 'teririTabFlipIn',
        unusedKeyframes: ['teririTabScaleIn', 'teririTabSlideIn'],
      },
      {
        style: 'scale',
        expectedKeyframe: 'teririTabScaleIn',
        unusedKeyframes: ['teririTabFlipIn', 'teririTabSlideIn'],
      },
      {
        style: 'slide',
        expectedKeyframe: 'teririTabSlideIn',
        unusedKeyframes: ['teririTabFlipIn', 'teririTabScaleIn'],
      },
    ];

    for (const item of cases) {
      const config = parseConfig(
        createMapConfigReader({ 'motion.tabStyle': item.style }),
      );
      const result = generateCss(config);

      // 原生标签页节点直接绑定对应入场动画，且三种风格统一声明 z-index: 2
      assert.match(
        result.css,
        new RegExp(
          `\\.tabs-container > \\.tab \\{[\\s\\S]*?z-index:\\s*2;[\\s\\S]*?animation:\\s*${item.expectedKeyframe} var\\(--teriri-duration-base\\)`,
        ),
      );
      // 清理非原生死类名与冗余位移动画
      assert.doesNotMatch(result.css, /\.tab\.moveLeft\b/);
      assert.doesNotMatch(result.css, /\.tab\.moveRight\b/);
      assert.doesNotMatch(result.css, /\.tab\.newTab\b/);
      assert.doesNotMatch(result.css, /@keyframes tabMoveLeft\b/);
      assert.doesNotMatch(result.css, /@keyframes tabMoveRight\b/);
      // 仅输出当前选中风格的关键帧，且关键帧内不包含离散属性 z-index
      const kfMatch = result.css.match(
        new RegExp(`@keyframes ${item.expectedKeyframe} \\{[\\s\\S]*?\\n\\}`),
      );
      assert.ok(kfMatch, `tabStyle=${item.style} 应输出 @keyframes ${item.expectedKeyframe}`);
      assert.doesNotMatch(kfMatch[0], /z-index\s*:/);
      for (const unused of item.unusedKeyframes) {
        assert.doesNotMatch(result.css, new RegExp(`@keyframes ${unused}`));
      }
    }
  });

  it('悬停窗应具备断行保护且不覆写原生宽高，命令面板遮罩移除全屏 blur，列表移除 width 收缩', () => {
    const config = parseConfig(
      createMapConfigReader({
        'modules.windowTransition': true,
      }),
    );
    const result = generateCss(config, { assetsRoot: REPO_ROOT });

    // 悬停窗断行保护（不再强制覆写宽高与外层滚动条，以兼容可拖拽缩放）
    assert.match(result.css, /overflow-wrap:\s*anywhere;/);
    assert.doesNotMatch(
      result.css,
      /\.monaco-hover:not\(\.hidden\) \{[^}]*(?:width:\s*fit-content|max-width:|max-height:|overflow-[xy]:\s*auto)/,
    );

    // 移除 210vw/210vh 与全屏 filter: blur
    assert.doesNotMatch(result.css, /210vw/);
    assert.doesNotMatch(result.css, /210vh/);
    assert.doesNotMatch(
      result.css,
      /div\.quick-input-widget::after/,
    );

    // 移除非合成层 width: 97%/98% 与非法 transition: translateX
    assert.doesNotMatch(result.css, /width:\s*9[78]%/);
    assert.doesNotMatch(result.css, /transition:\s*translateX/);
    assert.match(result.css, /\.interactive-session \.monaco-list-row/);
    assert.match(result.css, /\.extensions-list \.monaco-list-row/);

    // 开启 windowTransition 时使用精简合并后的 :is(...) 且不含 :has(iframe)
    assert.ok(result.enabledModules.includes('windowTransition'));
    assert.match(result.css, /transition-property:\s*top, left, width, height;/);
    assert.doesNotMatch(result.css, /:has\(iframe\)/);
  });

  it('多主题令牌应基于原生变量派生，浅色收敛亮度、高对比度使用 contrastBorder、关键字高亮无硬编码亮黄', () => {
    const autoConfig = parseConfig(createMapConfigReader({ 'visual.brightness': 130 }));
    const autoResult = generateCss(autoConfig, { assetsRoot: REPO_ROOT });

    assert.match(autoResult.css, /color-mix\(in srgb, var\(--vscode-editorWidget-background,/);
    assert.match(autoResult.css, /color-mix\(in srgb, var\(--vscode-menu-background,/);
    assert.match(autoResult.css, /var\(--vscode-widget-border,/);
    assert.match(autoResult.css, /var\(--vscode-editorLineNumber-activeForeground,/);
    // 浅色主题亮度收敛至不超过 105%
    assert.match(
      autoResult.css,
      /\.monaco-workbench\.vs \{[\s\S]*?--teriri-brightness:\s*105%;/,
    );
    // 高对比度主题使用 --vscode-contrastBorder 与高不透明度
    assert.match(
      autoResult.css,
      /\.monaco-workbench\.hc-black \{[\s\S]*?--teriri-border-color:\s*var\(--vscode-contrastBorder,/,
    );
    assert.match(
      autoResult.css,
      /\.monaco-workbench\.hc-light \{[\s\S]*?--teriri-border-color:\s*var\(--vscode-contrastBorder,/,
    );
    // 关键字高亮移除硬编码亮黄 #fede5d，采用静态 text-shadow 不再输出重绘动画 teririKeywordGlowIn
    assert.doesNotMatch(autoResult.css, /#fede5d/i);
    assert.doesNotMatch(autoResult.css, /--font-color-1:\s*currentColor;/);
    assert.doesNotMatch(autoResult.css, /teririKeywordGlowIn/);
    assert.match(
      autoResult.css,
      /span\.mtk8 \{\n  text-shadow: 0 0 6px color-mix\(in srgb, currentColor 45%, transparent\);\n\}/,
    );
    // 统一两档浮层变量
    assert.match(autoResult.css, /--teriri-overlay-shadow-elevated:/);
    assert.match(autoResult.css, /--teriri-overlay-shadow-subtle:/);

    // 强制浅色模式下 :root 亮度同样收敛且文字发光为 none
    const lightConfig = parseConfig(
      createMapConfigReader({ 'theme.mode': 'light', 'visual.brightness': 140 }),
    );
    const lightResult = generateCss(lightConfig, { assetsRoot: REPO_ROOT });
    assert.match(lightResult.css, /--teriri-brightness:\s*105%;/);
    assert.match(lightResult.css, /--teriri-text-shadow-active:\s*none;/);
  });

  it('.monaco-workbench 作用域应在 auto/dark/light 三种模式下同步重声明内部复合变量（含 --teriri-backdrop），且 :root 保留扩展令牌', () => {
    const compositeVars = [
      '--teriri-backdrop:',
      '--teriri-backdrop-soft:',
      '--teriri-backdrop-strong:',
      '--teriri-backdrop-elevated:',
      '--teriri-backdrop-subtle:',
      '--teriri-overlay-border:',
      '--teriri-overlay-shadow-elevated:',
      '--teriri-overlay-shadow-subtle:',
    ];

    for (const mode of ['auto', 'dark', 'light'] as const) {
      const config = parseConfig(createMapConfigReader({ 'theme.mode': mode }));
      const result = generateCss(config, { assetsRoot: REPO_ROOT });
      const rootBlockMatch = result.css.match(/:root \{\n([\s\S]*?)\n\}/);
      assert.ok(rootBlockMatch, `theme.mode=${mode} 应包含 :root 变量块`);
      assert.match(rootBlockMatch[1], /--teriri-backdrop:/);
      assert.match(rootBlockMatch[1], /--teriri-opacity:/);
      assert.match(rootBlockMatch[1], /--teriri-blur:/);

      const workbenchBlockMatch = result.css.match(/\.monaco-workbench \{\n([\s\S]*?)\n\}/);
      assert.ok(workbenchBlockMatch, `theme.mode=${mode} 应包含 .monaco-workbench 复合变量块`);
      const blockBody = workbenchBlockMatch[1];
      for (const variableName of compositeVars) {
        assert.ok(
          blockBody.includes(variableName),
          `theme.mode=${mode} 的 .monaco-workbench 块应重声明 ${variableName}`,
        );
      }
    }
  });

  it('默认配置应收敛视觉装饰（无彩虹光标、无光晕、无编辑区外阴影、无硬编码悬停字体且无 20px 文本阴影），高对比度双向防护在全模式生效', () => {
    const defaultConfig = parseConfig(createMapConfigReader({}));
    const defaultResult = generateCss(defaultConfig, { assetsRoot: REPO_ROOT });

    // 默认配置收敛检查
    assert.doesNotMatch(defaultResult.css, /teririRainbowCursor/);
    assert.doesNotMatch(defaultResult.css, /div\.cursor::after/);
    assert.doesNotMatch(defaultResult.css, /div\.view-lines\.monaco-mouse-cursor-text/);
    assert.doesNotMatch(defaultResult.css, /\.monaco-hover:not\(\.hidden\) \{[^}]*font-family:/);
    assert.doesNotMatch(defaultResult.css, /0 0 20px/);
    assert.match(defaultResult.css, /width:\s*2px !important;/);
    assert.match(defaultResult.css, /text-shadow:\s*var\(--teriri-text-shadow-active\);/);
    assert.match(
      defaultResult.css,
      /\.monaco-workbench\.vs \{[\s\S]*?--teriri-text-shadow-active:\s*none;/,
    );

    // 主动开启 cursor.glow 时收敛光晕强度并通过非高对比度作用域彻底隔离高对比度主题
    const glowConfig = parseConfig(
      createMapConfigReader({
        'cursor.style': 'rainbow',
        'cursor.width': 4,
        'cursor.glow': true,
      }),
    );
    const glowResult = generateCss(glowConfig, { assetsRoot: REPO_ROOT });
    assert.match(glowResult.css, /teririRainbowCursor/);
    assert.match(
      glowResult.css,
      /\.monaco-workbench:not\(\.vs\):not\(\.hc-black\):not\(\.hc-light\) div\.cursor::after \{/,
    );
    assert.doesNotMatch(glowResult.css, /brightness\(180%\)/);

    // auto / dark / light 三种模式下均同时输出 hc-black 与 hc-light 完整无障碍防护块
    for (const mode of ['auto', 'dark', 'light'] as const) {
      const modeConfig = parseConfig(createMapConfigReader({ 'theme.mode': mode }));
      const modeResult = generateCss(modeConfig, { assetsRoot: REPO_ROOT });

      const hcSpecs: Array<{ selector: string; expectedTextGlowFallback: string }> = [
        { selector: '\\.monaco-workbench\\.hc-black', expectedTextGlowFallback: '#ffffff' },
        { selector: '\\.monaco-workbench\\.hc-light', expectedTextGlowFallback: '#000000' },
      ];

      for (const { selector, expectedTextGlowFallback } of hcSpecs) {
        const blockMatch = modeResult.css.match(
          new RegExp(`^${selector} \\{\\n([\\s\\S]*?)\\n\\}`, 'm'),
        );
        assert.ok(blockMatch, `theme.mode=${mode} 应包含 ${selector} 防护块`);
        const body = blockMatch[1];
        assert.doesNotMatch(body, /color-mix\(/);
        assert.match(body, /--teriri-blur:\s*0px;/);
        assert.match(body, /--teriri-brightness:\s*100%;/);
        assert.match(body, /--teriri-saturate:\s*100%;/);
        assert.match(body, /--teriri-backdrop:\s*none;/);
        assert.match(body, /--teriri-backdrop-soft:\s*none;/);
        assert.match(body, /--teriri-backdrop-strong:\s*none;/);
        assert.match(body, /--teriri-shadow-color:\s*transparent;/);
        assert.match(body, /--teriri-overlay-bg:\s*transparent;/);
        assert.match(
          body,
          new RegExp(
            `--teriri-text-glow:\\s*var\\(--vscode-editorLineNumber-activeForeground, ${expectedTextGlowFallback}\\);`,
          ),
        );
        assert.match(body, /--teriri-overlay-shadow-elevated:\s*none;/);
        assert.match(body, /--teriri-overlay-shadow-subtle:\s*none;/);
        assert.match(body, /--teriri-text-shadow-active:\s*none;/);
        assert.match(body, /--teriri-overlay-border:\s*1px solid var\(--teriri-border-color\);/);
      }
    }
  });

  it('侧边栏 Emoji 指示图标应默认关闭，开启 sidebar.showEmojiIndicator 后恢复输出', () => {
    const defaultConfig = parseConfig(createMapConfigReader({}));
    const defaultResult = generateCss(defaultConfig, { assetsRoot: REPO_ROOT });
    assert.doesNotMatch(defaultResult.css, /content:\s*"🔍"/);
    assert.doesNotMatch(defaultResult.css, /content:\s*"👈"/);

    const enabledConfig = parseConfig(
      createMapConfigReader({ 'sidebar.showEmojiIndicator': true }),
    );
    const enabledResult = generateCss(enabledConfig, { assetsRoot: REPO_ROOT });
    assert.match(enabledResult.css, /content:\s*"🔍"/);
    assert.match(enabledResult.css, /content:\s*"👈"/);
  });

  it('buildPreviewCssDocument 应生成含诊断元信息与完整 CSS 的预览内容，并正确处理禁用状态与告警', () => {
    const enabledConfig = parseConfig(
      createMapConfigReader({
        customCss: '.preview-check { outline: 1px solid cyan; }',
      }),
    );
    const preview = buildPreviewCssDocument(enabledConfig, {
      assetsRoot: REPO_ROOT,
      detectedColorTheme: 'light',
    });

    assert.match(preview.content, /仅预览，未修改 workbench\.html/);
    assert.match(preview.content, /全局开关：已启用/);
    assert.match(preview.content, /主题适配：自动适配深浅色 \(auto\)（当前探测：浅色）/);
    assert.match(preview.content, /已启用模块（14\/15）：.*毛玻璃与背景透明/);
    assert.match(preview.content, /附加样式分段（2）：光标样式、内联自定义 CSS 片段/);
    assert.match(preview.content, /告警提示：无/);
    assert.match(preview.content, /\.preview-check \{ outline: 1px solid cyan; \}/);
    assert.equal(preview.warnings.length, 0);

    // 校验 auto 未传 detectedColorTheme 时无空括号，以及 dark / light 强制模式使用中文标签
    const autoUnknownPreview = buildPreviewCssDocument(enabledConfig, {
      assetsRoot: REPO_ROOT,
    });
    assert.match(
      autoUnknownPreview.content,
      /主题适配：自动适配深浅色 \(auto\)\n/,
    );
    assert.doesNotMatch(autoUnknownPreview.content, /当前探测/);

    const darkPreview = buildPreviewCssDocument(
      parseConfig(createMapConfigReader({ 'theme.mode': 'dark' })),
      { assetsRoot: REPO_ROOT, detectedColorTheme: 'light' },
    );
    assert.match(darkPreview.content, /主题适配：强制深色玻璃 \(dark\)\n/);

    const lightPreview = buildPreviewCssDocument(
      parseConfig(createMapConfigReader({ 'theme.mode': 'light' })),
      { assetsRoot: REPO_ROOT, detectedColorTheme: 'dark' },
    );
    assert.match(lightPreview.content, /主题适配：强制浅色玻璃 \(light\)\n/);

    const disabledConfig = parseConfig(createMapConfigReader({ enabled: false }));
    const disabledPreview = buildPreviewCssDocument(disabledConfig, {
      assetsRoot: REPO_ROOT,
      detectedColorTheme: 'dark',
    });
    assert.match(disabledPreview.content, /全局开关：已禁用/);
    assert.match(disabledPreview.content, /已启用模块（0\/15）：无/);
    assert.match(disabledPreview.content, /附加样式分段（0）：无/);
    assert.match(
      disabledPreview.content,
      /当前全局总开关为已禁用状态/,
    );
    assert.doesNotMatch(disabledPreview.content, /teririStyle\.enabled/);
    assert.equal(disabledPreview.css, '');

    const missingFileConfig = parseConfig(
      createMapConfigReader({
        customCssPath: path.join(os.tmpdir(), 'teriri-preview-missing-file.css'),
      }),
    );
    const warningPreview = buildPreviewCssDocument(missingFileConfig, {
      assetsRoot: REPO_ROOT,
      detectedColorTheme: 'dark',
    });
    assert.equal(warningPreview.warnings.length, 1);
    assert.match(warningPreview.content, /告警提示（1）：/);
    assert.match(warningPreview.content, /未能读取外部自定义 CSS 文件/);
  });

  it('package.json 命令注册应与 COMMAND_IDS 保持一致且包含 teririStyle.previewCss', () => {
    const pkgRaw = fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as {
      contributes: {
        commands: Array<{ command: string; title: string; category?: string }>;
      };
    };

    const pkgCommandIds = pkg.contributes.commands.map((item) => item.command).sort();
    const codeCommandIds = Object.values(COMMAND_IDS).sort();
    assert.deepEqual(pkgCommandIds, codeCommandIds);

    const previewCmd = pkg.contributes.commands.find(
      (item) => item.command === COMMAND_IDS.previewCss,
    );
    assert.ok(previewCmd, '应注册 teririStyle.previewCss 命令');
    assert.equal(previewCmd.category, 'Teriri 样式');
    assert.equal(previewCmd.title, '预览当前生成的 CSS');

    const exportCmd = pkg.contributes.commands.find(
      (item) => item.command === COMMAND_IDS.exportProfile,
    );
    assert.ok(exportCmd, '应注册 teririStyle.exportProfile 命令');
    assert.equal(exportCmd.category, 'Teriri 样式');
    assert.equal(exportCmd.title, '导出配置档案 (JSON)');

    const importCmd = pkg.contributes.commands.find(
      (item) => item.command === COMMAND_IDS.importProfile,
    );
    assert.ok(importCmd, '应注册 teririStyle.importProfile 命令');
    assert.equal(importCmd.category, 'Teriri 样式');
    assert.equal(importCmd.title, '导入配置档案 (JSON)');
  });

  it('仓库应彻底清除遗留外置 CSS 资产目录与 legacyAssets.ts 加载器', () => {
    assert.equal(fs.existsSync(path.join(REPO_ROOT, 'Style')), false, '不应保留废弃的 Style/ 目录');
    assert.equal(fs.existsSync(path.join(REPO_ROOT, 'Animate')), false, '不应保留废弃的 Animate/ 目录');
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, 'src', 'styles', 'legacyAssets.ts')),
      false,
      '不应保留脆弱的 src/styles/legacyAssets.ts 加载器',
    );
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, 'src', 'styles', 'modules', 'index.ts')),
      true,
      '应存在按 UI 域拆分后的 src/styles/modules/index.ts 聚合出口',
    );
  });

  it('高频动效应全面迁移至合成层、移除高频布局过渡、降低模糊开销且精确收敛 prefers-reduced-motion', () => {
    const config = parseConfig(
      createMapConfigReader({
        'cursor.style': 'rainbow',
        'cursor.glow': true,
      }),
    );
    const { css } = generateCss(config);

    // 彩虹光标使用伪元素合成层单属性 opacity 动画，限定聚焦态编辑器且无冗余 will-change 与 filter: blur
    const rainbowKf = css.match(/@keyframes teririRainbowCursor \{[\s\S]*?\n\}/);
    assert.ok(rainbowKf, '彩虹光标开启时应定义 @keyframes teririRainbowCursor');
    assert.doesNotMatch(rainbowKf[0], /background-position/);
    assert.match(rainbowKf[0], /opacity/);
    assert.doesNotMatch(rainbowKf[0], /transform/);
    assert.match(
      css,
      /\.monaco-editor\.focused \.cursors-layer:not\(\.cursor-block-outline-style\) > div\.cursor::before \{[^}]*animation:\s*teririRainbowCursor/,
    );
    assert.doesNotMatch(css, /will-change:\s*opacity/);
    assert.doesNotMatch(css, /will-change:\s*transform,\s*opacity/);
    assert.doesNotMatch(css, /div\.cursor::after \{[^}]*filter:\s*blur/);

    // 标签页激活与活动行号关键帧仅动画化合成层属性
    const tabActiveKf = css.match(/@keyframes teririTabActive \{[\s\S]*?\n\}/);
    assert.ok(tabActiveKf, '应定义 @keyframes teririTabActive');
    assert.doesNotMatch(tabActiveKf[0], /\b(?:color|text-shadow|box-shadow)\s*:/);

    const lineBigKf = css.match(/@keyframes teririFadeLightBigIn \{[\s\S]*?\n\}/);
    assert.ok(lineBigKf, '应定义 @keyframes teririFadeLightBigIn');
    assert.doesNotMatch(lineBigKf[0], /\b(?:color|text-shadow|box-shadow)\s*:/);

    // 移除高频组件上的 top / left / height 布局过渡
    assert.doesNotMatch(css, /\.monaco-list-rows\[style\*="height"\]/);
    assert.doesNotMatch(css, /\.monaco-list-row\[style\*="top"\]/);
    assert.doesNotMatch(css, /\.lightBulbWidget/);
    assert.doesNotMatch(css, /transition:\s*[^;]*\b(?:top|left|height)\b/);
    assert.doesNotMatch(css, /resizableContentHoverWidget/);

    // 粘性滚动头与补全弹窗使用 Subtle 低开销模糊档
    assert.match(
      css,
      /div\.sticky-widget \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/,
    );
    assert.doesNotMatch(
      css,
      /div\.sticky-widget \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-strong\);/,
    );
    assert.match(
      css,
      /\.overflowingContentWidgets \.editor-widget\.suggest-widget,\n\.monaco-editor \.contentWidgets \.editor-widget\.suggest-widget,\n\.overflowingContentWidgets \.suggest-details-container > \.suggest-details,\n\.monaco-editor \.contentWidgets \.suggest-details-container > \.suggest-details \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/,
    );

    // prefers-reduced-motion 严禁使用 .monaco-workbench * 全局通配符
    const reducedBlock = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
    assert.ok(reducedBlock, '应输出 @media (prefers-reduced-motion: reduce) 规则');
    assert.doesNotMatch(reducedBlock[0], /\.monaco-workbench \*/);
    assert.match(reducedBlock[0], /--teriri-duration-base:\s*0\.01ms;/);
  });

  it('关键字高亮应保留主题原有语法色且不覆写 color，资源管理器应收敛 focused 选择器避免抵消 selected 位移', () => {
    const config = parseConfig(
      createMapConfigReader({
        'typography.keywordHighlightSelector': 'span.mtk4',
      }),
    );
    const { css } = generateCss(config);

    // 关键字规则采用静态 text-shadow 保留主题原有语法色，不输出重绘动画且通过 :is(...) 在浅色/高对比度下重置
    assert.match(
      css,
      /span\.mtk4 \{\n  text-shadow: 0 0 6px color-mix\(in srgb, currentColor 45%, transparent\);\n\}/,
    );
    assert.doesNotMatch(css, /span\.mtk4 \{[^}]*--font-color-[01]/);
    assert.doesNotMatch(css, /teririKeywordGlowIn/);
    assert.match(
      css,
      /\.monaco-workbench:is\(\.vs, \.hc-black, \.hc-light\) :is\(span\.mtk4\) \{\n  text-shadow: none;\n\}/,
    );

    // 资源管理器 .focused 收敛为 .focused:not(.selected)，保留 .selected 的 translateX(2px)
    assert.match(
      css,
      /\.explorer-folders-view > \.monaco-list > \.monaco-scrollable-element \.monaco-list-row\.focused:not\(\.selected\),/,
    );
    assert.match(
      css,
      /\.explorer-folders-view > \.monaco-list > \.monaco-scrollable-element \.monaco-list-row\.selected \{\n  transform: translateX\(2px\);\n\}/,
    );
  });

  it('CSS 清洗器应拦截未闭合引号与括号、过滤非法命名色并兼容标准命名色与 color() 函数', () => {
    // 选择器引号内括号合法，未闭合引号/括号/方括号应回退
    assert.equal(
      sanitizeCssSelector('span[data-label="a(b)"]', 'span.mtk8'),
      'span[data-label="a(b)"]',
    );
    assert.equal(sanitizeCssSelector('span[title="foo', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector("span[title='foo", 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span:not(.a', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.a)', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span[data-x', 'span.mtk8'), 'span.mtk8');

    // 字体族未闭合引号/括号应回退
    assert.equal(sanitizeFontFamily('"JetBrains Mono', ''), '');
    assert.equal(sanitizeFontFamily('Arial(', ''), '');

    // 标准 CSS Color 4 命名色与关键字合法，任意字母串应拒绝
    assert.equal(sanitizeCssColor('rebeccapurple', '#00e5ff'), 'rebeccapurple');
    assert.equal(sanitizeCssColor('Cyan', '#00e5ff'), 'Cyan');
    assert.equal(sanitizeCssColor('transparent', '#00e5ff'), 'transparent');
    assert.equal(sanitizeCssColor('currentColor', '#00e5ff'), 'currentColor');
    assert.equal(sanitizeCssColor('notarealcolor', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('foobar', '#00e5ff'), '#00e5ff');

    // color() 与嵌套 color-mix() 合法，括号失配或尾随内容应拒绝
    assert.equal(
      sanitizeCssColor('color(display-p3 1 0.5 0 / 0.8)', '#00e5ff'),
      'color(display-p3 1 0.5 0 / 0.8)',
    );
    assert.equal(
      sanitizeCssColor(
        'color-mix(in srgb, var(--vscode-editor-foreground) 50%, transparent)',
        '#00e5ff',
      ),
      'color-mix(in srgb, var(--vscode-editor-foreground) 50%, transparent)',
    );
    assert.equal(sanitizeCssColor('rgb(0, 0, 0))', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('rgb(0, 0, 0', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('rgb(0, 0, 0) red', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('rgb(0, 0, 0) extra()', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('color()', '#00e5ff'), '#00e5ff');
  });

  it('两档浮层表面令牌、统一间距与小圆角令牌、四向面板圆角及常驻栏表面令牌应完整生效', () => {
    const config = parseConfig(createMapConfigReader({}));
    const { css } = generateCss(config);

    // :root 定义两档语义化毛玻璃、统一间距、整数小圆角与常驻栏表面令牌
    assert.match(css, /--teriri-backdrop-elevated:\s*var\(--teriri-backdrop-strong\);/);
    assert.match(css, /--teriri-backdrop-subtle:\s*var\(--teriri-backdrop-soft\);/);
    assert.match(css, /--teriri-space-xs:\s*4px;/);
    assert.match(css, /--teriri-space-sm:\s*6px;/);
    assert.match(css, /--teriri-space-md:\s*8px;/);
    assert.match(css, /--teriri-overlay-padding-compact:\s*var\(--teriri-space-xs\) var\(--teriri-space-sm\);/);
    assert.match(css, /--teriri-overlay-padding:\s*var\(--teriri-space-sm\) var\(--teriri-space-md\);/);
    assert.match(css, /--teriri-radius-sm:\s*8px;/);
    assert.match(css, /--teriri-chrome-bg:\s*color-mix\(/);
    assert.match(css, /--teriri-statusbar-bg:\s*color-mix\(in srgb, var\(--vscode-statusBar-background,/);
    assert.match(css, /--teriri-activitybar-bg:\s*color-mix\(in srgb, var\(--vscode-activityBar-background,/);

    // Elevated 档（命令面板、查找框、通知中心、右键主菜单伪元素背景层）
    assert.match(css, /div\.quick-input-widget \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-elevated\);/);
    assert.match(css, /div\.monaco-editor \.find-widget \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-elevated\);/);
    assert.match(
      css,
      /\.notifications-center\.visible,\n\.notifications-toasts \.notification-toast \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-elevated\);/,
    );
    assert.match(css, /\.monaco-menu-container::before \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-elevated\);/);

    // Subtle 档（粘性滚动栏、补全框、悬停框、非菜单上下文视图、子菜单）
    assert.match(
      css,
      /div\.sticky-widget \{[^}]*border-bottom:\s*var\(--teriri-overlay-border\);[^}]*box-shadow:\s*var\(--teriri-overlay-shadow-subtle\);[^}]*border-bottom-left-radius:\s*var\(--teriri-radius-sm\);/,
    );
    assert.match(
      css,
      /\.overflowingContentWidgets \.editor-widget\.suggest-widget,\n\.monaco-editor \.contentWidgets \.editor-widget\.suggest-widget,\n\.overflowingContentWidgets \.suggest-details-container > \.suggest-details,\n\.monaco-editor \.contentWidgets \.suggest-details-container > \.suggest-details \{[^}]*border-radius:\s*var\(--teriri-overlay-radius\);/,
    );
    assert.match(css, /\.monaco-hover:not\(\.hidden\) \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/);
    assert.match(
      css,
      /\.context-view\.monaco-component:not\(:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\)\) \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/,
    );
    assert.match(
      css,
      /\.monaco-submenu\.monaco-menu-container::before \{[^}]*background-color:\s*var\(--teriri-submenu-bg\);[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/,
    );

    // 消除分数圆角 calc(var(--teriri-radius) * 0.67) 并仅在面板外缘施加头部圆角
    assert.doesNotMatch(css, /calc\(var\(--teriri-radius\) \* 0\.67\)/);
    for (const side of ['bottom', 'left', 'right']) {
      assert.match(
        css,
        new RegExp(`\\.part\\.panel\\.basepanel\\.${side}\\.pane-composite-part \\.composite\\.title\\.has-composite-bar \\{`),
      );
    }
    assert.doesNotMatch(
      css,
      /\.part\.panel\.basepanel\.top\.pane-composite-part \.composite\.title\.has-composite-bar \{/,
    );

    // 高对比度主题下两档语义化毛玻璃置 none 且常驻栏背景无 color-mix
    for (const selector of ['\\.monaco-workbench\\.hc-black', '\\.monaco-workbench\\.hc-light']) {
      const blockMatch = css.match(new RegExp(`^${selector} \\{\\n([\\s\\S]*?)\\n\\}`, 'm'));
      assert.ok(blockMatch);
      assert.match(blockMatch[1], /--teriri-backdrop-elevated:\s*none;/);
      assert.match(blockMatch[1], /--teriri-backdrop-subtle:\s*none;/);
      assert.match(blockMatch[1], /--teriri-chrome-bg:\s*var\(--vscode-sideBar-background,/);
      assert.match(blockMatch[1], /--teriri-statusbar-bg:\s*var\(--vscode-statusBar-background,/);
      assert.match(blockMatch[1], /--teriri-activitybar-bg:\s*var\(--vscode-activityBar-background,/);
    }
  });

  it('命令面板应使用外置视口遮罩，菜单应单层毛玻璃且无 forwards，通知中心无通配 div 透明且无全局滚动容器缩放动画', () => {
    const config = parseConfig(createMapConfigReader({}));
    const { css } = generateCss(config);

    // 外置视口遮罩挂在 .monaco-workbench::before，不再存在内部 fixed 伪元素遮罩
    assert.doesNotMatch(css, /div\.quick-input-widget::after/);
    assert.match(
      css,
      /\.monaco-workbench:has\(> div\.quick-input-widget:not\(\[style\*="display: none"\]\)\)::before \{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*pointer-events:\s*none;[^}]*z-index:\s*2500;/,
    );

    // 上下文视图与菜单/悬浮框/代码操作菜单/输入框校验气泡单层宿主分离，且 .monaco-menu-container 动画不含 forwards
    assert.match(
      css,
      /\.context-view\.monaco-component:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\) \{[^}]*backdrop-filter:\s*none;[^}]*border:\s*none;[^}]*box-shadow:\s*none;/,
    );
    assert.match(
      css,
      /\.monaco-menu-container \{\n  animation: teririRightClickMenuIn var\(--teriri-duration-base\) var\(--teriri-easing\);\n\}/,
    );
    assert.doesNotMatch(css, /teririRightClickMenuIn[^;]*forwards/);

    // 通知中心移除广谱后代 div 强制透明，仅透明化结构壳层容器
    assert.doesNotMatch(css, /\.notifications-center\.visible div \{/);
    assert.match(css, /\.notifications-center\.visible > \.notifications-center-header,/);
    assert.match(css, /\.notifications-center\.visible > \.notifications-list-container,/);

    // 移除全局 .monaco-scrollable-element 强制透明、圆角与缩放动画
    assert.doesNotMatch(css, /@keyframes teririScrollableIn/);
    assert.doesNotMatch(css, /animation:\s*teririScrollableIn/);
    assert.doesNotMatch(
      css,
      /\.title\.tabs\.show-file-icons,[^{]*\.monaco-scrollable-element/,
    );
    assert.doesNotMatch(
      css,
      /\.title\.tabs\.show-file-icons,[^{]*\.context-view\b/,
    );
  });

  it('悬停框、标签页、四向活动栏、状态栏与线形光标应全面兼容新版 VS Code 交互', () => {
    const config = parseConfig(
      createMapConfigReader({
        'cursor.style': 'rainbow',
        'cursor.width': 3,
      }),
    );
    const { css } = generateCss(config);

    // 悬停框解耦：不强制宽高与外层滚动条，舒适内边距仅作用于编辑器悬停区并排除工作台短提示框
    assert.doesNotMatch(css, /\.monaco-hover:not\(\.hidden\) \{[^}]*padding:\s*1em 2em/);
    assert.match(
      css,
      /\.monaco-hover:not\(\.hidden\):not\(\.monaco-workbench-hover\) \.monaco-hover-content \{\n  padding: var\(--teriri-overlay-padding\);\n\}/,
    );

    // 标签页悬停不覆写 animation，且激活标签页保留悬停反馈
    const tabHoverBlock = css.match(/\.tabs-container > \.tab:hover \{\n([\s\S]*?)\n\}/);
    assert.ok(tabHoverBlock, '应存在 .tabs-container > .tab:hover 样式块');
    assert.doesNotMatch(tabHoverBlock[1], /\banimation\s*:/);
    assert.match(css, /\.tabs-container > \.tab\.active:hover \{/);

    // 状态栏应用半透明背景、顶部圆角与边框，并同时覆盖链接项与 span.statusbar-item-label
    assert.match(
      css,
      /footer\.part\.statusbar \{[^}]*background-color:\s*var\(--teriri-statusbar-bg, var\(--teriri-chrome-bg\)\) !important;[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);[^}]*border-top-left-radius:\s*var\(--teriri-radius-sm\);/,
    );
    assert.match(css, /footer\.part\.statusbar \.statusbar-item > span\.statusbar-item-label/);

    // 活动栏覆盖左/右/顶/底全部布局位置（含顶底同级 .global-activity）、半透明背景与对称分隔边框
    assert.match(
      css,
      /\.part\.activitybar,\n\.part\.sidebar > \.header-or-footer > \.composite-bar-container,\n\.part\.sidebar > \.header-or-footer > \.global-activity \{[^}]*background-color:\s*var\(--teriri-activitybar-bg, var\(--teriri-chrome-bg\)\) !important;/,
    );
    assert.match(css, /\.part\.activitybar\.left \{[^}]*border-right:/);
    assert.match(css, /\.part\.activitybar\.right \{[^}]*border-left:/);
    assert.match(
      css,
      /\.part\.activitybar\.top,\n\.part\.sidebar > \.header\.header-or-footer > \.composite-bar-container,\n\.part\.sidebar > \.header\.header-or-footer > \.global-activity \{[^}]*border-bottom:/,
    );
    assert.match(
      css,
      /\.part\.activitybar\.bottom,\n\.part\.sidebar > \.footer\.header-or-footer > \.composite-bar-container,\n\.part\.sidebar > \.footer\.header-or-footer > \.global-activity \{[^}]*border-top:/,
    );

    // 光标宽度仅限定于非高对比度主题的线形光标容器，不匹配通用 div.cursor.monaco-mouse-cursor-text，且彩虹动画隔离在 ::before
    assert.match(
      css,
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor \.cursors-layer\.cursor-line-style > div\.cursor\.monaco-mouse-cursor-text,\n\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor \.cursors-layer\.cursor-line-thin-style > div\.cursor\.monaco-mouse-cursor-text \{\n  width: 3px !important;\n\}/,
    );
    assert.doesNotMatch(css, /^div\.cursor\.monaco-mouse-cursor-text \{/m);
    assert.match(
      css,
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor\.focused \.cursors-layer:not\(\.cursor-block-outline-style\) > div\.cursor::before \{[^}]*animation:\s*teririRainbowCursor/,
    );
    assert.doesNotMatch(css, /^div\.cursor \{[^}]*animation:/m);
  });

  it('底部面板、副侧边栏与弹窗三类模块应独立开关、复用语义令牌、兼容高对比度与减弱动态效果且不触碰终端画布', () => {
    const defaultConfig = parseConfig(createMapConfigReader({}));
    const defaultResult = generateCss(defaultConfig);

    // 1. 默认全部开启并写入 enabledModules
    assert.ok(defaultResult.enabledModules.includes('panel'));
    assert.ok(defaultResult.enabledModules.includes('auxiliaryBar'));
    assert.ok(defaultResult.enabledModules.includes('dialogs'));

    // 2. 包含目标选择器与语义令牌，严禁对终端画布加滤镜
    assert.match(defaultResult.css, /\.part\.panel\.basepanel\.pane-composite-part \{/);
    assert.match(defaultResult.css, /--teriri-panel-bg:/);
    assert.match(defaultResult.css, /\.part\.auxiliarybar \{[^}]*background-color:\s*var\(--teriri-chrome-bg\) !important;/);
    assert.match(defaultResult.css, /\.part\.auxiliarybar\.right \{[^}]*border-left:/);
    assert.match(defaultResult.css, /\.part\.auxiliarybar\.left \{[^}]*border-right:/);
    assert.match(defaultResult.css, /\.part\.auxiliarybar \.interactive-session \.monaco-list-row \{[^}]*transform:\s*none !important;/);
    assert.match(
      defaultResult.css,
      /\.monaco-dialog-box \{[^}]*backdrop-filter:\s*var\(--teriri-backdrop-elevated\);[^}]*box-shadow:\s*var\(--teriri-overlay-shadow-elevated\);/,
    );
    assert.match(
      defaultResult.css,
      /\.peekview-widget \{[^}]*border-radius:\s*var\(--teriri-overlay-radius\);[^}]*box-shadow:\s*var\(--teriri-overlay-shadow-subtle\);/,
    );
    assert.doesNotMatch(defaultResult.css, /\.xterm-screen\s*[{,]/);

    // 3. 高对比度主题下 --teriri-panel-bg 为不透明原生变量（无 color-mix）
    for (const selector of ['\\.monaco-workbench\\.hc-black', '\\.monaco-workbench\\.hc-light']) {
      const blockMatch = defaultResult.css.match(
        new RegExp(`^${selector} \\{\\n([\\s\\S]*?)\\n\\}`, 'm'),
      );
      assert.ok(blockMatch);
      assert.match(blockMatch[1], /--teriri-panel-bg:\s*var\(--vscode-panel-background,/);
    }

    // 4. prefers-reduced-motion 白名单应覆盖三类新模块的动效选择器
    const reducedBlock = defaultResult.css.match(
      /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/,
    );
    assert.ok(reducedBlock);
    assert.match(reducedBlock[0], /\.part\.panel \.composite\.title \.action-item \.action-label/);
    assert.match(reducedBlock[0], /\.part\.auxiliarybar \.composite\.title \.action-item \.action-label/);
    assert.match(reducedBlock[0], /\.monaco-dialog-box/);
    assert.match(reducedBlock[0], /\.peekview-widget/);

    // 5. 单独关闭任意一个新模块时仅移除对应规则，不影响其余模块与 glassmorphism
    const noPanel = generateCss(
      parseConfig(createMapConfigReader({ 'modules.panel': false })),
    );
    assert.ok(!noPanel.enabledModules.includes('panel'));
    assert.ok(noPanel.enabledModules.includes('glassmorphism'));
    assert.ok(noPanel.enabledModules.includes('auxiliaryBar'));
    assert.ok(noPanel.enabledModules.includes('dialogs'));
    assert.doesNotMatch(noPanel.css, /模块：底部面板/);
    assert.doesNotMatch(noPanel.css, /\.part\.panel\.basepanel/);

    const noAux = generateCss(
      parseConfig(createMapConfigReader({ 'modules.auxiliaryBar': false })),
    );
    assert.ok(!noAux.enabledModules.includes('auxiliaryBar'));
    assert.doesNotMatch(noAux.css, /模块：副侧边栏/);
    assert.doesNotMatch(noAux.css, /\.part\.auxiliarybar \{/);

    const noDialogs = generateCss(
      parseConfig(createMapConfigReader({ 'modules.dialogs': false })),
    );
    assert.ok(!noDialogs.enabledModules.includes('dialogs'));
    assert.doesNotMatch(noDialogs.css, /模块：模态对话框与内联 Peek 视图/);
    assert.doesNotMatch(noDialogs.css, /\.monaco-dialog-box \{/);
    assert.doesNotMatch(noDialogs.css, /\.peekview-widget \{/);

    // 6. 关闭 motion.enabled 后三个新模块均不输出任何 animation: 或 transition: 规则
    const staticConfig = parseConfig(
      createMapConfigReader({ 'motion.enabled': false }),
    );
    for (const cssChunk of [
      buildPanelModule(staticConfig),
      buildAuxiliaryBarModule(staticConfig),
      buildDialogsModule(staticConfig),
    ]) {
      assert.doesNotMatch(cssChunk, /\banimation\s*:/);
      assert.doesNotMatch(cssChunk, /\btransition\s*:/);
    }
  });

  it('运行时渲染性能优化：悬浮框单层毛玻璃、副侧边栏仅模糊标题栏、窗口过渡精确收敛与 5 处冗余动效彻底清理', () => {
    const config = parseConfig(
      createMapConfigReader({
        'modules.windowTransition': true,
        'cursor.style': 'rainbow',
      }),
    );
    const { css } = generateCss(config);

    // 1. 关键字高亮无重绘动画且无 teririFadeLightIn / div.ibwrapper
    assert.doesNotMatch(css, /teririKeywordGlowIn/);
    assert.doesNotMatch(css, /teririFadeLightIn/);
    assert.doesNotMatch(css, /div\.ibwrapper/);

    // 2. 悬浮框、代码操作菜单与输入框校验气泡单层毛玻璃隔离（外层 .context-view 统一排除四类内部宿主）
    assert.match(
      css,
      /\.context-view\.monaco-component:not\(:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\)\) \{/,
    );
    assert.match(
      css,
      /\.context-view\.monaco-component:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\) \{[^}]*background-color:\s*transparent !important;[^}]*backdrop-filter:\s*none;[^}]*border:\s*none;[^}]*box-shadow:\s*none;/,
    );
    assert.match(
      css,
      /\.context-view\.monaco-component:not\(:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\)\):is\(\.top\.left, \.top\.right, \.bottom\.left, \.bottom\.right\)\[style\*="left"\],/,
    );

    // 3. 副侧边栏模糊策略对齐底部面板：整块容器无 backdrop-filter，仅标题栏施加柔和毛玻璃与半透明背景
    const auxContainerMatch = css.match(/\.part\.auxiliarybar \{\n([\s\S]*?)\n\}/);
    assert.ok(auxContainerMatch, '应存在 .part.auxiliarybar 容器规则');
    assert.doesNotMatch(auxContainerMatch[1], /backdrop-filter/);
    assert.match(
      css,
      /\.part\.auxiliarybar > \.composite\.title \{[^}]*background-color:\s*var\(--teriri-chrome-bg\) !important;[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/,
    );
    const paneHeaderMatch = css.match(/\.part\.auxiliarybar \.pane-header \{\n([\s\S]*?)\n\}/);
    assert.ok(paneHeaderMatch, '应存在 .part.auxiliarybar .pane-header 规则');
    assert.doesNotMatch(paneHeaderMatch[1], /\btransition\s*:/);

    // 4. 窗口平移选择器包含分割线拖拽保护与后代终端容器排除，移除宽泛 div[style*=""] 与通配符 * 排除列表
    assert.match(
      css,
      /\.monaco-workbench:not\(:has\(\.monaco-sash\.active\)\) \.split-view-container > \.split-view-view:not\(:has\(\.terminal-outer-container, \.terminal-editor\)\) \{\n  transition-property: top, left, width, height;/,
    );
    assert.doesNotMatch(css, /div\[style\*="top"\]/);
    assert.doesNotMatch(css, /\.editor-scrollable \*/);

    // 5. 标签页激活脉冲下沉至 .tab.active .tab-label（避免失焦重播入场），扩展列表无死 transition
    assert.match(
      css,
      /\.tabs-container > \.tab\.active \.tab-label \{\n  animation: teririTabActive var\(--teriri-duration-base\) var\(--teriri-easing\);\n\}/,
    );
    assert.doesNotMatch(
      css,
      /\.extensions-list > \.monaco-list > \.monaco-scrollable-element \.monaco-list-row \{/,
    );
  });

  it('严格选择器与颜色值清洗：拦截 5 类非法选择器与 2 类未闭合方括号颜色函数，放行合法复合输入', () => {
    // 5 类非法选择器：尾逗号、前导逗号、连续逗号、首尾悬空组合符、!important（不区分大小写）
    assert.equal(sanitizeCssSelector('span.mtk8,', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector(',span.mtk8', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8,,span.mtk4', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8 >', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('> span.mtk8', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8 +', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('~ span.mtk8', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8 !important', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8 !IMPORTANT', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk4, span.mtk8 ! important', 'span.mtk8'), 'span.mtk8');

    // 放行合法多选择器、组合符、属性内逗号与函数伪类
    assert.equal(
      sanitizeCssSelector('span.mtk4, span.mtk8', 'span.mtk8'),
      'span.mtk4, span.mtk8',
    );
    assert.equal(
      sanitizeCssSelector('span[data-a="1,2"]', 'span.mtk8'),
      'span[data-a="1,2"]',
    );
    assert.equal(
      sanitizeCssSelector('.view-lines > .view-line span.mtk4, :is(span.mtk8, span.mtk9)', 'span.mtk8'),
      '.view-lines > .view-line span.mtk4, :is(span.mtk8, span.mtk9)',
    );

    // 2 类未闭合方括号颜色函数应拦截回退
    assert.equal(sanitizeCssColor('var(--x, [unclosed)', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('var(--x, unclosed])', '#00e5ff'), '#00e5ff');
  });

  it('编辑器多选择器应隔离至浅色与高对比度主题，动效关闭时不输出冗余 animation: none', () => {
    const multiSelectorConfig = parseConfig(
      createMapConfigReader({
        'typography.keywordHighlightSelector': 'span.mtk4, span.mtk8',
      }),
    );
    const multiResult = generateCss(multiSelectorConfig);
    assert.match(
      multiResult.css,
      /span\.mtk4, span\.mtk8 \{\n  text-shadow: 0 0 6px color-mix\(in srgb, currentColor 45%, transparent\);\n\}/,
    );
    assert.match(
      multiResult.css,
      /\.monaco-workbench:is\(\.vs, \.hc-black, \.hc-light\) :is\(span\.mtk4, span\.mtk8\) \{\n  text-shadow: none;\n\}/,
    );
    assert.doesNotMatch(multiResult.css, /\.monaco-workbench\.vs span\.mtk4, span\.mtk8/);

    const staticConfig = parseConfig(
      createMapConfigReader({
        'motion.enabled': false,
        'typography.keywordHighlightSelector': 'span.mtk4, span.mtk8',
      }),
    );
    const staticResult = generateCss(staticConfig);
    assert.doesNotMatch(staticResult.css, /\banimation\s*:\s*none\s*;/);
  });

  it('无障碍降级规则应按启用模块与子配置动态裁剪，全模块关闭无残留，彩虹光标追加 will-change: auto', () => {
    // 1. 全部 15 个模块关闭且 cursor.style 为 default 时，省略空的选择器规则块（无任何 !important 选择器）
    const allOffConfig = parseConfig(
      createMapConfigReader({
        'modules.glassmorphism': false,
        'modules.sidebar': false,
        'modules.editor': false,
        'modules.tabs': false,
        'modules.commandPalette': false,
        'modules.statusBar': false,
        'modules.activityBar': false,
        'modules.notifications': false,
        'modules.menus': false,
        'modules.scrollbar': false,
        'modules.panel': false,
        'modules.auxiliaryBar': false,
        'modules.dialogs': false,
        'modules.titleBar': false,
        'modules.windowTransition': false,
        'cursor.style': 'default',
      }),
    );
    const allOffResult = generateCss(allOffConfig);
    const allOffReduced = allOffResult.css.match(
      /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/,
    );
    assert.ok(allOffReduced, '应保留时长变量降级媒体查询');
    assert.doesNotMatch(allOffReduced[0], /!important/);
    assert.doesNotMatch(allOffReduced[0], /animation-duration/);
    assert.doesNotMatch(allOffReduced[0], /transition-duration/);

    // 2. 开启彩虹光标、Emoji 指示与窗口过渡时，精确输出对应降级选择器且不残留冗余 will-change: auto
    const richConfig = parseConfig(
      createMapConfigReader({
        'cursor.style': 'rainbow',
        'sidebar.showEmojiIndicator': true,
        'modules.windowTransition': true,
      }),
    );
    const richResult = generateCss(richConfig);
    const richReduced = richResult.css.match(
      /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/,
    );
    assert.ok(richReduced);
    assert.match(
      richReduced[0],
      /\.monaco-workbench:not\(:has\(\.monaco-sash\.active\)\) \.split-view-container > \.split-view-view:not\(:has\(\.terminal-outer-container, \.terminal-editor\)\)/,
    );
    assert.match(
      richReduced[0],
      /\.monaco-editor\.focused \.cursors-layer > div\.cursor::before/,
    );
    assert.doesNotMatch(richReduced[0], /will-change:\s*auto !important/);
    assert.match(richReduced[0], /span\.monaco-icon-name-container::after/);
    assert.match(
      richReduced[0],
      /\.context-view\.monaco-component:not\(:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\)\)/,
    );
    assert.doesNotMatch(richReduced[0], /div\.ibwrapper/);
    assert.doesNotMatch(richReduced[0], /\.part\.auxiliarybar \.pane-header/);
    assert.doesNotMatch(richReduced[0], /span\.mtk8/);

    // 3. 默认配置关闭 Emoji、彩虹光标与窗口过渡时，降级块中不应残留这三类选择器
    const defaultResult = generateCss(parseConfig(createMapConfigReader({})));
    const defaultReduced = defaultResult.css.match(
      /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/,
    );
    assert.ok(defaultReduced);
    assert.doesNotMatch(defaultReduced[0], /span\.monaco-icon-name-container::after/);
    assert.doesNotMatch(defaultReduced[0], /div\.cursor::before/);
    assert.doesNotMatch(defaultReduced[0], /will-change:\s*auto !important/);
    assert.doesNotMatch(defaultReduced[0], /\.split-view-container > \.split-view-view/);
  });

  it('新版 VS Code DOM 选择器对齐：消除失效 .composite-viewlet、修正面板接缝圆角并全覆盖顶底活动栏 .global-activity', () => {
    for (const mode of ['dark', 'light', 'auto'] as const) {
      const { css } = generateCss(
        parseConfig(createMapConfigReader({ 'theme.mode': mode })),
      );

      // 彻底清除不存在的 .composite-viewlet，成对命中 .composite.panel 与 .composite.viewlet
      assert.doesNotMatch(css, /\.composite-viewlet\b/);
      assert.match(
        css,
        /\.part\.panel > \.content > \.composite\.panel,\n\.part\.panel > \.content > \.composite\.viewlet \{\n  animation: teririFadeIn/,
      );
      assert.match(
        css,
        /\.part\.auxiliarybar > \.content > \.composite\.viewlet \{\n  animation: teririFadeIn/,
      );

      // 减弱动态效果白名单同步包含 .composite.panel、.composite.viewlet 与 .global-activity
      const reducedBlock = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
      assert.ok(reducedBlock, `theme.mode=${mode} 应输出 prefers-reduced-motion 规则`);
      assert.doesNotMatch(reducedBlock[0], /\.composite-viewlet\b/);
      assert.match(reducedBlock[0], /\.part\.panel > \.content > \.composite\.panel/);
      assert.match(reducedBlock[0], /\.part\.panel > \.content > \.composite\.viewlet/);
      assert.match(reducedBlock[0], /\.part\.auxiliarybar > \.content > \.composite\.viewlet/);
      assert.match(
        reducedBlock[0],
        /\.part\.sidebar > \.header-or-footer > \.global-activity \.action-item \.action-label/,
      );

      // 四向面板外框与标题栏圆角均统一对齐至 --teriri-radius-sm，不在 top/left/right 内侧接缝施加底边圆角
      const bottomPanelTitle = css.match(
        /\.part\.panel\.basepanel\.bottom\.pane-composite-part \.composite\.title\.has-composite-bar \{\n([\s\S]*?)\n\}/,
      );
      assert.ok(bottomPanelTitle);
      assert.match(bottomPanelTitle[1], /border-top-left-radius:\s*var\(--teriri-radius-sm\);/);
      assert.match(bottomPanelTitle[1], /border-top-right-radius:\s*var\(--teriri-radius-sm\);/);

      assert.doesNotMatch(
        css,
        /\.part\.panel\.basepanel\.top\.pane-composite-part \.composite\.title\.has-composite-bar \{/,
      );

      const leftPanelTitle = css.match(
        /\.part\.panel\.basepanel\.left\.pane-composite-part \.composite\.title\.has-composite-bar \{\n([\s\S]*?)\n\}/,
      );
      assert.ok(leftPanelTitle);
      assert.match(leftPanelTitle[1], /border-top-right-radius:\s*var\(--teriri-radius-sm\);/);
      assert.doesNotMatch(leftPanelTitle[1], /border-bottom-/);

      const rightPanelTitle = css.match(
        /\.part\.panel\.basepanel\.right\.pane-composite-part \.composite\.title\.has-composite-bar \{\n([\s\S]*?)\n\}/,
      );
      assert.ok(rightPanelTitle);
      assert.match(rightPanelTitle[1], /border-top-left-radius:\s*var\(--teriri-radius-sm\);/);
      assert.doesNotMatch(rightPanelTitle[1], /border-bottom-/);

      // 顶底活动栏 .global-activity 具备完整圆角、悬停与选中缩放规则
      assert.match(
        css,
        /\.part\.sidebar > \.header-or-footer > \.global-activity \.action-item \.action-label \{\n  border-radius: var\(--teriri-list-radius\);/,
      );
      assert.match(
        css,
        /\.part\.sidebar > \.header-or-footer > \.global-activity \.action-item:hover \.action-label \{\n  transform: scale\(1\.1\);/,
      );
      assert.match(
        css,
        /\.part\.sidebar > \.header-or-footer > \.global-activity \.action-item\.checked \.action-label \{\n  transform: scale\(1\.06\);/,
      );
    }
  });

  it('虚拟列表排除矩阵应统一覆盖全部 14 类排除目标，合并重复块为 3 组且清理 4 条死规则', () => {
    const { css } = generateCss(parseConfig(createMapConfigReader({})));
    const expectedExclusions = [
      '.explorer-folders-view .monaco-list-row',
      '.outline-pane .monaco-list-row',
      '.interactive-session .monaco-list-row',
      '.extensions-list .monaco-list-row',
      '.code-cell-row',
      '.markdown-cell-row',
      '.action-widget .monaco-list-row',
      '.settings-tree-container .monaco-list-row',
      '.quick-input-list .monaco-list-row',
      '.monaco-editor .overflowingContentWidgets .monaco-list-row',
      '.notifications-list-container .monaco-list-row',
      '.monaco-select-box-dropdown-container .monaco-list-row',
      '.peekview-widget .monaco-list-row',
      '.monaco-editor .contentWidgets .monaco-list-row',
    ];

    assert.equal(LIST_ROW_EXCLUDED_SELECTORS.length, 14);
    const scrollbarSection = css.split('/* === 模块：滚动条与列表滚动/聚焦 === */')[1]?.split('/* === ')[0] ?? '';
    const listNotBlocks = [...scrollbarSection.matchAll(/\.monaco-list-row:not\(([\s\S]*?)\)(?::hover|\.focused)? \{/g)];
    assert.equal(listNotBlocks.length, 3, '应合并为过渡+入场、悬停与聚焦共 3 组统一的 :not(...) 排除块');
    for (const block of listNotBlocks) {
      for (const selector of expectedExclusions) {
        assert.ok(
          block[1].includes(selector),
          `列表排除块应包含 ${selector}`,
        );
      }
    }

    // 已清理针对已排除容器的 4 条 [style*=...] 首屏死规则
    assert.doesNotMatch(css, /\.quick-input-widget \.monaco-list-rows\[style\*=/);
    assert.doesNotMatch(css, /\.settings-tree-container \.monaco-list-rows\[style\*=/);
  });

  it('主题语义与高对比度无障碍防护：输入框隔离高对比度与重命名框、活动标签引用变量、状态栏保留调试与无文件夹语义色', () => {
    const { css } = generateCss(parseConfig(createMapConfigReader({})));

    // 1. 输入框温和半透明底色限定在非高对比度且非重命名输入框场景
    assert.doesNotMatch(css, /^div\.monaco-inputbox \{/m);
    assert.match(
      css,
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) div\.monaco-inputbox:not\(\.rename-input\) \{\n  background-color: var\(--teriri-input-bg\) !important;\n\}/,
    );

    // 2. 活动标签页使用 var(--teriri-text-shadow-active)，不再硬编码 text-shadow
    const activeTabBlock = css.match(/\.tabs-container > \.tab\.active \{\n([\s\S]*?)\n\}/);
    assert.ok(activeTabBlock);
    assert.match(activeTabBlock[1], /text-shadow:\s*var\(--teriri-text-shadow-active\);/);
    assert.doesNotMatch(activeTabBlock[1], /0 0 1px var\(--vscode-tab-activeForeground\)/);

    // 3. 状态栏派生常规/调试/无文件夹三态变量，并在高对比度下回退不透明原生色
    assert.match(css, /--teriri-statusbar-debugging-bg:\s*color-mix\(in srgb, var\(--vscode-statusBar-debuggingBackground,/);
    assert.match(css, /--teriri-statusbar-nofolder-bg:\s*color-mix\(in srgb, var\(--vscode-statusBar-noFolderBackground,/);
    assert.match(
      css,
      /\.monaco-workbench\.no-folder footer\.part\.statusbar \{\n  background-color: var\(--teriri-statusbar-nofolder-bg, var\(--teriri-statusbar-bg, var\(--teriri-chrome-bg\)\)\) !important;\n\}/,
    );
    assert.match(
      css,
      /\.monaco-workbench\.debugging footer\.part\.statusbar \{\n  background-color: var\(--teriri-statusbar-debugging-bg, var\(--teriri-statusbar-bg, var\(--teriri-chrome-bg\)\)\) !important;\n\}/,
    );
    // 调试态规则位于无文件夹态之后，保证同时命中时调试态优先
    assert.ok(
      css.indexOf('.monaco-workbench.no-folder footer.part.statusbar') <
        css.indexOf('.monaco-workbench.debugging footer.part.statusbar'),
      '调试态状态栏规则应位于无文件夹态之后以保证优先级',
    );

    for (const selector of ['\\.monaco-workbench\\.hc-black', '\\.monaco-workbench\\.hc-light']) {
      const blockMatch = css.match(new RegExp(`^${selector} \\{\\n([\\s\\S]*?)\\n\\}`, 'm'));
      assert.ok(blockMatch);
      assert.match(
        blockMatch[1],
        /--teriri-statusbar-debugging-bg:\s*var\(--vscode-statusBar-debuggingBackground,/,
      );
      assert.match(
        blockMatch[1],
        /--teriri-statusbar-nofolder-bg:\s*var\(--vscode-statusBar-noFolderBackground,/,
      );
      assert.doesNotMatch(blockMatch[1], /color-mix\(/);
    }
  });

  it('四类浮层修复：Peek 与右键菜单伪元素毛玻璃解耦、弹窗通知内部列表透明重置与命令面板响应式高度约束', () => {
    const { css } = generateCss(parseConfig(createMapConfigReader({})));

    // 1. Peek 视图去裁切与 .body::before 伪元素毛玻璃解耦
    const peekWidgetBlock = css.match(/\.peekview-widget \{\n([\s\S]*?)\n\}/);
    assert.ok(peekWidgetBlock, '应存在 .peekview-widget 基础规则');
    assert.doesNotMatch(peekWidgetBlock[1], /overflow:\s*hidden/);

    const peekHeadBlock = css.match(/\.peekview-widget \.head \{\n([\s\S]*?)\n\}/);
    assert.ok(peekHeadBlock);
    assert.match(peekHeadBlock[1], /border-top-left-radius:\s*var\(--teriri-overlay-radius\);/);
    assert.match(peekHeadBlock[1], /border-top-right-radius:\s*var\(--teriri-overlay-radius\);/);

    const peekBodyBlock = css.match(/\.peekview-widget \.body \{\n([\s\S]*?)\n\}/);
    assert.ok(peekBodyBlock);
    assert.match(peekBodyBlock[1], /position:\s*relative;/);
    assert.match(peekBodyBlock[1], /z-index:\s*0;/);
    assert.match(peekBodyBlock[1], /border-bottom-left-radius:\s*var\(--teriri-overlay-radius\);/);
    assert.match(peekBodyBlock[1], /border-bottom-right-radius:\s*var\(--teriri-overlay-radius\);/);
    assert.doesNotMatch(peekBodyBlock[1], /backdrop-filter/);
    assert.doesNotMatch(peekBodyBlock[1], /\b(?:transform|filter|contain|isolation)\s*:/);

    const peekBodyBefore = css.match(/\.peekview-widget \.body::before \{\n([\s\S]*?)\n\}/);
    assert.ok(peekBodyBefore, '应由 .peekview-widget .body::before 承载毛玻璃');
    assert.match(peekBodyBefore[1], /position:\s*absolute;/);
    assert.match(peekBodyBefore[1], /inset:\s*0;/);
    assert.match(peekBodyBefore[1], /z-index:\s*-1;/);
    assert.match(peekBodyBefore[1], /pointer-events:\s*none;/);
    assert.match(peekBodyBefore[1], /border-radius:\s*inherit;/);
    assert.match(peekBodyBefore[1], /background-color:\s*var\(--teriri-chrome-bg\);/);
    assert.match(peekBodyBefore[1], /backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/);

    // 2. 右键菜单 .monaco-menu-container::before 伪元素毛玻璃解耦，子菜单保留轻量毛玻璃
    const menuContainerBlock = css.match(/\.monaco-menu-container \{\n([\s\S]*?)\n\}/);
    assert.ok(menuContainerBlock);
    assert.match(menuContainerBlock[1], /position:\s*relative;/);
    assert.match(menuContainerBlock[1], /z-index:\s*0;/);
    assert.match(menuContainerBlock[1], /background-color:\s*transparent !important;/);
    assert.doesNotMatch(menuContainerBlock[1], /backdrop-filter/);
    assert.doesNotMatch(menuContainerBlock[1], /\b(?:transform|filter|contain|isolation)\s*:/);

    const menuBeforeBlock = css.match(/\.monaco-menu-container::before \{\n([\s\S]*?)\n\}/);
    assert.ok(menuBeforeBlock, '应由 .monaco-menu-container::before 承载毛玻璃');
    assert.match(menuBeforeBlock[1], /position:\s*absolute;/);
    assert.match(menuBeforeBlock[1], /inset:\s*0;/);
    assert.match(menuBeforeBlock[1], /z-index:\s*-1;/);
    assert.match(menuBeforeBlock[1], /pointer-events:\s*none;/);
    assert.match(menuBeforeBlock[1], /border-radius:\s*inherit;/);
    assert.match(menuBeforeBlock[1], /background-color:\s*var\(--teriri-surface-bg\);/);
    assert.match(menuBeforeBlock[1], /backdrop-filter:\s*var\(--teriri-backdrop-elevated\);/);

    const submenuBlock = css.match(/\.action-item \.monaco-submenu \{\n([\s\S]*?)\n\}/);
    assert.ok(submenuBlock, '应存在 .action-item .monaco-submenu 样式块');
    assert.doesNotMatch(submenuBlock[1], /backdrop-filter/);
    assert.doesNotMatch(submenuBlock[1], /background-color/);
    assert.match(
      css,
      /\.monaco-submenu\.monaco-menu-container::before \{\n  background-color: var\(--teriri-submenu-bg\);\n  backdrop-filter: var\(--teriri-backdrop-subtle\);\n\}/,
    );

    // 3. 弹窗通知内部列表结构透明重置（与通知中心对称，无广谱 div 透明选择器）
    assert.match(
      css,
      /\.notifications-toasts \.notification-toast \.notifications-list-container,\n\.notifications-toasts \.notification-toast \.notifications-list-container > \.monaco-list,\n\.notifications-toasts \.notification-toast \.notifications-list-container > \.monaco-list > \.monaco-scrollable-element,\n\.notifications-toasts \.notification-toast \.notifications-list-container \.monaco-list-rows \{\n  background-color: transparent !important;\n\}/,
    );
    assert.doesNotMatch(css, /\.notifications-toasts \.notification-toast div \{/);

    // 4. 命令面板克制 top 偏移与外层视口剩余高度 max-height 约束，不覆写内部 .monaco-list 高度
    const quickInputBlock = css.match(/div\.quick-input-widget \{\n([\s\S]*?)\n\}/);
    assert.ok(quickInputBlock);
    assert.doesNotMatch(quickInputBlock[1], /top:\s*20vh/);
    assert.match(quickInputBlock[1], /top:\s*clamp\(24px, 8vh, 96px\) !important;/);
    assert.match(
      quickInputBlock[1],
      /max-height:\s*calc\(100vh - clamp\(24px, 8vh, 96px\) - 24px\);/,
    );
    assert.doesNotMatch(
      css,
      /div\.quick-input-widget \.quick-input-list \.monaco-list/,
    );

    // 5. 关闭动效后静态浮层解耦与高度约束依然完整保留
    const staticCss = generateCss(
      parseConfig(createMapConfigReader({ 'motion.enabled': false })),
    ).css;
    assert.match(staticCss, /\.peekview-widget \.body::before \{/);
    assert.match(staticCss, /\.monaco-menu-container::before \{/);
    assert.match(staticCss, /max-height:\s*calc\(100vh - clamp\(24px, 8vh, 96px\) - 24px\);/);
  });

  it('第 15 模块顶部自定义标题栏应受 modules.titleBar 独立控制、具备高对比度降级、保留拖拽区与窗口控件安全约束并按需注册减弱动态效果', () => {
    const defaultResult = generateCss(parseConfig(createMapConfigReader({})));
    assert.ok(defaultResult.enabledModules.includes('titleBar'));

    // 1. 标题栏毛玻璃下沉至 ::before 伪元素且引用 --teriri-titlebar-bg，不修改 -webkit-app-region、z-index、overflow 或窗口按钮热区
    assert.match(defaultResult.css, /--teriri-titlebar-bg:\s*color-mix\(in srgb, var\(--vscode-titleBar-activeBackground,/);
    const titleBarRootMatch = defaultResult.css.match(/\.part\.titlebar \{\n([\s\S]*?)\n\}/);
    assert.ok(titleBarRootMatch, '应存在 .part.titlebar 样式块');
    assert.match(titleBarRootMatch[1], /background-color:\s*transparent !important;/);
    assert.match(titleBarRootMatch[1], /border-bottom:\s*1px solid var\(--teriri-border-color\);/);
    assert.doesNotMatch(titleBarRootMatch[1], /backdrop-filter/);
    assert.doesNotMatch(titleBarRootMatch[1], /\bz-index\s*:/);
    assert.doesNotMatch(titleBarRootMatch[1], /overflow:\s*hidden/);

    const titleBarBeforeMatch = defaultResult.css.match(/\.part\.titlebar::before \{\n([\s\S]*?)\n\}/);
    assert.ok(titleBarBeforeMatch, '应由 .part.titlebar::before 承载毛玻璃');
    assert.match(titleBarBeforeMatch[1], /content:\s*"";/);
    assert.match(titleBarBeforeMatch[1], /position:\s*absolute;/);
    assert.match(titleBarBeforeMatch[1], /inset:\s*0;/);
    assert.match(titleBarBeforeMatch[1], /z-index:\s*-1;/);
    assert.match(titleBarBeforeMatch[1], /pointer-events:\s*none;/);
    assert.match(
      titleBarBeforeMatch[1],
      /background-color:\s*var\(--teriri-titlebar-bg, var\(--teriri-chrome-bg\)\);/,
    );
    assert.match(titleBarBeforeMatch[1], /backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/);

    const menubarBtnMatch = defaultResult.css.match(
      /\.part\.titlebar \.menubar-menu-button \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(menubarBtnMatch, '应存在 .part.titlebar .menubar-menu-button 样式块');
    assert.doesNotMatch(menubarBtnMatch[1], /\btransform\b/);
    assert.doesNotMatch(defaultResult.css, /\.part\.titlebar \.menubar-menu-button:hover\b/);
    assert.match(defaultResult.css, /\.part\.titlebar \.layout-controls-container \.action-label \{/);
    assert.match(
      defaultResult.css,
      /\.part\.titlebar \.command-center \.action-item\.command-center-center \{[^}]*background-color:\s*var\(--teriri-surface-bg\);[^}]*border:\s*var\(--teriri-overlay-border\);[^}]*border-radius:\s*var\(--teriri-radius-sm\);/,
    );
    assert.doesNotMatch(defaultResult.css, /-webkit-app-region\s*:/);
    assert.doesNotMatch(defaultResult.css, /\.window-controls-container\b/);

    // 2. 高对比度主题下 --teriri-titlebar-bg 自动回退不透明原生背景（无 color-mix）
    for (const selector of ['\\.monaco-workbench\\.hc-black', '\\.monaco-workbench\\.hc-light']) {
      const blockMatch = defaultResult.css.match(
        new RegExp(`^${selector} \\{\\n([\\s\\S]*?)\\n\\}`, 'm'),
      );
      assert.ok(blockMatch);
      assert.match(blockMatch[1], /--teriri-titlebar-bg:\s*var\(--vscode-titleBar-activeBackground,/);
      assert.doesNotMatch(blockMatch[1], /color-mix\(/);
    }

    // 3. prefers-reduced-motion 仅在 modules.titleBar 开启时包含标题栏动效选择器
    const reducedOn = defaultResult.css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
    assert.ok(reducedOn);
    assert.match(reducedOn[0], /\.part\.titlebar \.menubar-menu-button/);
    assert.match(reducedOn[0], /\.part\.titlebar \.layout-controls-container \.action-label/);

    // 4. 关闭 modules.titleBar 时完全剔除标题栏规则与减弱动态效果选择器，且不影响其余模块
    const noTitleBar = generateCss(
      parseConfig(createMapConfigReader({ 'modules.titleBar': false })),
    );
    assert.ok(!noTitleBar.enabledModules.includes('titleBar'));
    assert.equal(noTitleBar.enabledModules.length, 13);
    assert.doesNotMatch(noTitleBar.css, /模块：顶部自定义标题栏/);
    assert.doesNotMatch(noTitleBar.css, /\.part\.titlebar\b/);

    // 5. 关闭动效后 buildTitleBarModule 不输出任何 animation 或 transition
    const staticTitleBar = buildTitleBarModule(
      parseConfig(createMapConfigReader({ 'motion.enabled': false })),
    );
    assert.doesNotMatch(staticTitleBar, /\banimation\s*:/);
    assert.doesNotMatch(staticTitleBar, /\btransition\s*:/);
  });

  it('代码操作浮层（.action-widget）与内联对话浮层（.inline-chat-widget）应具备单层毛玻璃、圆角边框阴影与减弱动态效果收敛', () => {
    const { css } = generateCss(parseConfig(createMapConfigReader({})));

    // 1. .action-widget 单层毛玻璃样式且无 overflow: hidden
    const actionWidgetMatch = css.match(/\.action-widget \{\n([\s\S]*?)\n\}/);
    assert.ok(actionWidgetMatch, '应包含 .action-widget 静态样式块');
    assert.match(actionWidgetMatch[1], /background-color:\s*var\(--teriri-surface-bg\) !important;/);
    assert.match(actionWidgetMatch[1], /backdrop-filter:\s*var\(--teriri-backdrop-subtle\);/);
    assert.match(actionWidgetMatch[1], /border-radius:\s*var\(--teriri-overlay-radius\);/);
    assert.match(actionWidgetMatch[1], /border:\s*var\(--teriri-overlay-border\);/);
    assert.match(actionWidgetMatch[1], /box-shadow:\s*var\(--teriri-overlay-shadow-subtle\);/);
    assert.doesNotMatch(actionWidgetMatch[1], /overflow:\s*hidden/);

    // 2. 内联对话浮层单层毛玻璃样式（避免 .inline-chat 与 .inline-chat-widget 双层叠加）
    assert.match(
      css,
      /\.monaco-editor \.inline-chat-widget,\n\.monaco-editor \.zone-widget \.inline-chat:not\(:has\(\.inline-chat-widget\)\) \{[^}]*background-color:\s*var\(--teriri-surface-bg\) !important;[^}]*backdrop-filter:\s*var\(--teriri-backdrop-subtle\);[^}]*border-radius:\s*var\(--teriri-overlay-radius\);[^}]*border:\s*var\(--teriri-overlay-border\);[^}]*box-shadow:\s*var\(--teriri-overlay-shadow-subtle\);/,
    );

    // 3. prefers-reduced-motion 同步收录 .action-widget 与内联对话浮层选择器
    const reducedBlock = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
    assert.ok(reducedBlock);
    assert.match(reducedBlock[0], /\.action-widget/);
    assert.match(reducedBlock[0], /\.monaco-editor \.inline-chat-widget/);
  });

  it('block-outline 空心框光标在 solid 与 rainbow 模式下应保持透明底色仅着色边框，保留多光标原生绝对定位且全量隔离高对比度主题', () => {
    // 1. solid 模式（含光晕）
    const solidResult = generateCss(
      parseConfig(
        createMapConfigReader({
          'cursor.style': 'solid',
          'cursor.color': '#ff66cc',
          'cursor.glow': true,
        }),
      ),
    );
    assert.doesNotMatch(solidResult.css, /^div\.cursor \{/m);
    assert.match(solidResult.css, /--teriri-cursor-color:\s*#ff66cc;/);
    const solidCursorBlock = solidResult.css.match(
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor \.cursors-layer:not\(\.cursor-block-outline-style\) > div\.cursor \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(solidCursorBlock, '应包含非高对比度作用域下的 solid 实心光标规则');
    assert.match(solidCursorBlock[1], /background:\s*var\(--teriri-cursor-color\) !important;/);
    assert.doesNotMatch(solidCursorBlock[1], /position:\s*relative/);

    const solidOutlineBlock = solidResult.css.match(
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor \.cursors-layer\.cursor-block-outline-style > div\.cursor \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(solidOutlineBlock, '应包含非高对比度作用域下的 solid 空心框光标规则');
    assert.match(solidOutlineBlock[1], /background:\s*transparent !important;/);
    assert.match(solidOutlineBlock[1], /border-color:\s*var\(--teriri-cursor-color\) !important;/);
    assert.doesNotMatch(solidOutlineBlock[1], /position:\s*relative/);

    assert.match(
      solidResult.css,
      /\.monaco-workbench:not\(\.vs\):not\(\.hc-black\):not\(\.hc-light\) div\.cursor::after \{[^}]*position:\s*absolute;[^}]*background:\s*transparent !important;[^}]*box-shadow:\s*0 0 6px var\(--teriri-cursor-color\);[^}]*z-index:\s*-1;/,
    );

    // 2. rainbow 模式（含光晕与动效）
    const rainbowResult = generateCss(
      parseConfig(
        createMapConfigReader({
          'cursor.style': 'rainbow',
          'cursor.glow': true,
        }),
      ),
    );
    assert.doesNotMatch(rainbowResult.css, /^div\.cursor \{/m);
    const rainbowCursorBlock = rainbowResult.css.match(
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor \.cursors-layer:not\(\.cursor-block-outline-style\) > div\.cursor \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(rainbowCursorBlock, '应包含非高对比度作用域下的 rainbow 光标规则');
    assert.match(rainbowCursorBlock[1], /background:\s*linear-gradient\(/);
    assert.doesNotMatch(rainbowCursorBlock[1], /position:\s*relative/);

    const rainbowOutlineBlock = rainbowResult.css.match(
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor \.cursors-layer\.cursor-block-outline-style > div\.cursor \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(rainbowOutlineBlock, '应包含非高对比度作用域下的 rainbow 空心框光标规则');
    assert.match(rainbowOutlineBlock[1], /background:\s*transparent !important;/);
    assert.match(
      rainbowOutlineBlock[1],
      /border-color:\s*var\(--teriri-cursor-rainbow-outline\) !important;/,
    );
    assert.doesNotMatch(rainbowOutlineBlock[1], /position:\s*relative/);

    assert.match(
      rainbowResult.css,
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor\.focused \.cursors-layer:not\(\.cursor-block-outline-style\) > div\.cursor::before \{[^}]*position:\s*absolute;/,
    );
    assert.match(
      rainbowResult.css,
      /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-editor\.focused \.cursors-layer\.cursor-block-outline-style > div\.cursor::before \{[^}]*position:\s*absolute;[^}]*background:\s*transparent !important;[^}]*border:\s*1px solid var\(--teriri-cursor-rainbow-accent\);/,
    );
    assert.match(
      rainbowResult.css,
      /\.monaco-workbench:not\(\.vs\):not\(\.hc-black\):not\(\.hc-light\) div\.cursor::after \{[^}]*position:\s*absolute;[^}]*background:\s*transparent !important;[^}]*box-shadow:\s*0 0 6px var\(--teriri-cursor-rainbow-glow\);/,
    );
  });

  it('主题自适应光标令牌、标签页语义悬停前景色与高对比度阴影关闭应全面生效', () => {
    // 1. 默认配置（auto 模式）：:root 与 .vs-dark 输出 #00e5ff，.vs 输出高对比度深青色 #006d77
    const defaultResult = generateCss(parseConfig(createMapConfigReader({})));
    const rootBlock = defaultResult.css.match(/:root \{\n([\s\S]*?)\n\}/);
    assert.ok(rootBlock);
    assert.match(rootBlock[1], /--teriri-cursor-color:\s*#00e5ff;/);
    assert.match(
      defaultResult.css,
      /\.monaco-workbench\.vs \{[\s\S]*?--teriri-cursor-color:\s*#006d77;/,
    );
    assert.match(
      defaultResult.css,
      /\.monaco-workbench\.vs-dark \{[\s\S]*?--teriri-cursor-color:\s*#00e5ff;/,
    );

    // 2. 大写默认值 #00E5FF 与浅色主题（theme.mode='light' 及 auto 探测浅色）均自动输出 #006d77
    const lightModeResult = generateCss(
      parseConfig(
        createMapConfigReader({
          'theme.mode': 'light',
          'cursor.color': '#00E5FF',
        }),
      ),
    );
    const lightRootBlock = lightModeResult.css.match(/:root \{\n([\s\S]*?)\n\}/);
    assert.ok(lightRootBlock);
    assert.match(lightRootBlock[1], /--teriri-cursor-color:\s*#006d77;/);

    const detectedLightResult = generateCss(parseConfig(createMapConfigReader({})), {
      detectedColorTheme: 'light',
    });
    const detectedLightRoot = detectedLightResult.css.match(/:root \{\n([\s\S]*?)\n\}/);
    assert.ok(detectedLightRoot);
    assert.match(detectedLightRoot[1], /--teriri-cursor-color:\s*#006d77;/);

    // 3. 用户自定义合法光标色在深浅色作用域均保留用户值
    const customColorResult = generateCss(
      parseConfig(createMapConfigReader({ 'cursor.color': '#ff3399' })),
    );
    assert.match(
      customColorResult.css,
      /\.monaco-workbench\.vs \{[\s\S]*?--teriri-cursor-color:\s*#ff3399;/,
    );
    assert.match(
      customColorResult.css,
      /\.monaco-workbench\.vs-dark \{[\s\S]*?--teriri-cursor-color:\s*#ff3399;/,
    );

    // 4. 标签页悬停使用标签页语义变量（不再复用 --teriri-text-glow），按聚焦编辑器组作用域区分并在高对比度下关闭 .tab.active 内阴影
    const tabHoverBlock = defaultResult.css.match(
      /\.editor-group-container\.active \.tabs-container > \.tab:hover \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(tabHoverBlock);
    assert.match(
      tabHoverBlock[1],
      /color:\s*var\(--vscode-tab-hoverForeground, var\(--vscode-tab-activeForeground\)\);/,
    );
    assert.doesNotMatch(tabHoverBlock[1], /--teriri-text-glow/);

    const tabActiveHoverBlock = defaultResult.css.match(
      /\.editor-group-container\.active \.tabs-container > \.tab\.active:hover \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(tabActiveHoverBlock);
    assert.match(tabActiveHoverBlock[1], /color:\s*var\(--vscode-tab-activeForeground\);/);
    assert.doesNotMatch(tabActiveHoverBlock[1], /--teriri-text-glow/);

    assert.match(
      defaultResult.css,
      /\.monaco-workbench\.hc-black \.editor-group-container\.active \.tabs-container > \.tab\.active,\n\.monaco-workbench\.hc-light \.editor-group-container\.active \.tabs-container > \.tab\.active \{\n  box-shadow: none;\n\}/,
    );
  });

  it('上下文浮层入场动画应覆盖全部四个翻转锚点且与减弱动态效果一致排除 .monaco-inputbox-message', () => {
    const { css } = generateCss(parseConfig(createMapConfigReader({})));
    assert.match(
      css,
      /\.context-view\.monaco-component:not\(:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\)\):is\(\.top\.left, \.top\.right, \.bottom\.left, \.bottom\.right\)\[style\*="left"\],\n\.context-view\.monaco-component:not\(:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\)\):is\(\.top\.left, \.top\.right, \.bottom\.left, \.bottom\.right\)\[style\*="top"\] \{\n  animation: teririFadeBigIn var\(--teriri-duration-quick\) var\(--teriri-easing\);\n\}/,
    );
    const reducedBlock = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
    assert.ok(reducedBlock);
    assert.match(
      reducedBlock[0],
      /\.context-view\.monaco-component:not\(:has\(\.monaco-menu-container, \.monaco-hover, \.action-widget, \.monaco-inputbox-message\)\)/,
    );
  });

  it('零模糊真 none 降级、恒等滤镜剔除、动效关闭时长归零与私有背景变量按需输出应准确生效', () => {
    // 1. blur=0 且 brightness=100、saturate=100 时全部 backdrop 令牌降级为 none
    const zeroBlurResult = generateCss(
      parseConfig(
        createMapConfigReader({
          'visual.blur': 0,
          'visual.brightness': 100,
          'visual.saturate': 100,
        }),
      ),
    );
    assert.match(zeroBlurResult.css, /--teriri-backdrop:\s*none;/);
    assert.match(zeroBlurResult.css, /--teriri-backdrop-soft:\s*none;/);
    assert.match(zeroBlurResult.css, /--teriri-backdrop-strong:\s*none;/);
    assert.doesNotMatch(zeroBlurResult.css, /blur\(0px\)/);

    // 2. blur=0、brightness=120、saturate=100 时仅保留有效 brightness 滤镜，剔除 blur 与 saturate
    const partialFilterResult = generateCss(
      parseConfig(
        createMapConfigReader({
          'visual.blur': 0,
          'visual.brightness': 120,
          'visual.saturate': 100,
        }),
      ),
    );
    assert.match(
      partialFilterResult.css,
      /--teriri-backdrop:\s*brightness\(var\(--teriri-brightness\)\);/,
    );
    assert.doesNotMatch(partialFilterResult.css, /blur\(var\(--teriri-blur/);
    assert.doesNotMatch(partialFilterResult.css, /saturate\(var\(--teriri-saturate\)\)/);

    // 3. motion.enabled=false 时 4 个时长变量归零为 0ms，且关闭单模块时剔除对应私有背景变量并保留公共令牌
    const staticTrimmedResult = generateCss(
      parseConfig(
        createMapConfigReader({
          'motion.enabled': false,
          'modules.statusBar': false,
          'modules.activityBar': false,
          'modules.titleBar': false,
          'modules.panel': false,
          'modules.editor': false,
          'modules.menus': false,
        }),
      ),
    );
    assert.match(staticTrimmedResult.css, /--teriri-duration-base:\s*0ms;/);
    assert.match(staticTrimmedResult.css, /--teriri-duration-fast:\s*0ms;/);
    assert.match(staticTrimmedResult.css, /--teriri-duration-quick:\s*0ms;/);
    assert.match(staticTrimmedResult.css, /--teriri-duration-slow:\s*0ms;/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-statusbar-bg:/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-statusbar-debugging-bg:/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-statusbar-nofolder-bg:/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-activitybar-bg:/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-titlebar-bg:/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-panel-bg:/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-sticky-bg:/);
    assert.doesNotMatch(staticTrimmedResult.css, /--teriri-submenu-bg:/);
    // 公共扩展令牌仍在 :root 完整保留
    assert.match(staticTrimmedResult.css, /--teriri-blur:/);
    assert.match(staticTrimmedResult.css, /--teriri-opacity:/);
    assert.match(staticTrimmedResult.css, /--teriri-backdrop:/);
    assert.match(staticTrimmedResult.css, /--teriri-surface-bg:/);
    assert.match(staticTrimmedResult.css, /--teriri-chrome-bg:/);
    assert.match(staticTrimmedResult.css, /--teriri-border-color:/);
    assert.match(staticTrimmedResult.css, /--teriri-shadow-color:/);
    assert.match(staticTrimmedResult.css, /--teriri-radius:/);
  });

  it('清洗器边界加固：拒绝伪元素、非法颜色函数参数、!important 或空段字体及控制字符', () => {
    // 伪元素选择器拒绝
    assert.equal(sanitizeCssSelector('span.mtk8::after', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8::before', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8:before', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8:after', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8:first-line', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span.mtk8:first-letter', 'span.mtk8'), 'span.mtk8');
    // 属性字符串内含 :: 或 :before 合法放行
    assert.equal(
      sanitizeCssSelector('span[data-token="a::b"]', 'span.mtk8'),
      'span[data-token="a::b"]',
    );

    // 颜色函数参数校验
    assert.equal(sanitizeCssColor('var(foo)', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('rgb(not-a-color)', '#00e5ff'), '#00e5ff');
    assert.equal(
      sanitizeCssColor('var(--none, 0 0 999px red, 0 0 999px blue)', '#00e5ff'),
      '#00e5ff',
    );
    assert.equal(sanitizeCssColor('var(--my-color, )', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('var(--my-color, #00e5ff)', '#00e5ff'), 'var(--my-color, #00e5ff)');
    assert.equal(
      sanitizeCssColor('var(--my-color, rgb(0, 229, 255))', '#00e5ff'),
      'var(--my-color, rgb(0, 229, 255))',
    );
    assert.equal(sanitizeCssColor('oklch(0.7 0.15 180 / 80%)', '#00e5ff'), 'oklch(0.7 0.15 180 / 80%)');

    // 字体族空段与 !important 拒绝
    assert.equal(sanitizeFontFamily('"Fira Code" !important', ''), '');
    assert.equal(sanitizeFontFamily('a, , b', ''), '');
    assert.equal(sanitizeFontFamily(', sans-serif', ''), '');
    assert.equal(sanitizeFontFamily('sans-serif, ', ''), '');
    assert.equal(
      sanitizeFontFamily('"Font, Name", sans-serif', ''),
      '"Font, Name", sans-serif',
    );

    // \f 及 ASCII 控制字符在三类清洗器中均被拒绝
    assert.equal(sanitizeCssSelector('span.mtk4\f', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeCssSelector('span\u0000.mtk4', 'span.mtk8'), 'span.mtk8');
    assert.equal(sanitizeFontFamily('Arial\f, sans-serif', ''), '');
    assert.equal(sanitizeFontFamily('Arial\u001b', ''), '');
    assert.equal(sanitizeCssColor('#00e5ff\f', '#00e5ff'), '#00e5ff');
    assert.equal(sanitizeCssColor('rgb(0, 229, 255)\u007f', '#00e5ff'), '#00e5ff');
  });

  it('含 */ 闭合序列的外部 CSS 路径与预览告警应正确转义且保持注释配平', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-comment-escape-'));
    const starDir = path.join(tmpDir, 'a*');
    fs.mkdirSync(starDir, { recursive: true });
    const customFile = path.join(starDir, 'extra.css');
    fs.writeFileSync(customFile, '.safe-after-comment { opacity: 0.85; }', 'utf8');

    try {
      const config = parseConfig(
        createMapConfigReader({
          customCssPath: customFile,
        }),
      );
      const generated = generateCss(config);
      assert.equal(generated.warnings.length, 0);
      assert.match(generated.css, /\/\* === 外部自定义 CSS \(.*a\* \/extra\.css\) === \*\//);
      assert.match(generated.css, /\.safe-after-comment \{ opacity: 0\.85; \}/);

      // 缺失文件含 */ 路径时，预览文档头部注释中的告警同样被安全转义
      const missingPath = path.join(starDir, 'missing.css');
      const preview = buildPreviewCssDocument(
        parseConfig(createMapConfigReader({ customCssPath: missingPath })),
      );
      assert.equal(preview.warnings.length, 1);
      assert.match(preview.content, /a\* \/missing\.css/);
      // 头部仅在末尾有一处合法注释闭合
      const headerEndIdx = preview.content.indexOf('*/');
      assert.ok(headerEndIdx > 0);
      assert.ok(
        preview.content.slice(0, headerEndIdx).includes('a* /missing.css'),
        '含 */ 的告警文本不得提前闭合预览文档头注释',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('无障碍降级列表行选择器应与 scrollbar 14 项排除清单完全一致且无裸 .monaco-list-row', () => {
    const reducedCss = buildReducedMotionRule(parseConfig(createMapConfigReader({})));
    assert.doesNotMatch(reducedCss, /^\s*\.monaco-list-row,\s*$/m);
    assert.match(reducedCss, /\.monaco-list-row:not\(/);
    for (const excluded of LIST_ROW_EXCLUDED_SELECTORS) {
      assert.ok(
        reducedCss.includes(excluded),
        `buildReducedMotionRule 应包含 ${excluded}`,
      );
    }
  });

  it('高频编辑与调试浮层覆盖及横向分屏分割线：静态样式、纯合成层入场动效、调试栏包含块隔离与减弱动态效果同步', () => {
    const defaultResult = generateCss(parseConfig(createMapConfigReader({})));
    const { css } = defaultResult;

    // 1. 参数提示、符号重命名外框与终端/列表简易查找栏静态毛玻璃样式
    assert.match(
      css,
      /\.monaco-editor \.parameter-hints-widget,\n\.monaco-editor \.rename-box \{\n  background-color: var\(--teriri-surface-bg\) !important;\n  backdrop-filter: var\(--teriri-backdrop-subtle\);\n  border-radius: var\(--teriri-overlay-radius\);\n  border: var\(--teriri-overlay-border\);\n  box-shadow: var\(--teriri-overlay-shadow-subtle\);\n\}/,
    );
    assert.match(
      css,
      /\.simple-find-part \{\n  background-color: var\(--teriri-surface-bg\) !important;\n  backdrop-filter: var\(--teriri-backdrop-elevated\);\n  border-radius: var\(--teriri-overlay-radius\);\n  border: var\(--teriri-overlay-border\);\n  box-shadow: var\(--teriri-overlay-shadow-elevated\);\n\}/,
    );

    // 2. 调试浮动工具栏将毛玻璃下沉至 ::before 伪元素，本体无 overflow: hidden / backdrop-filter / transform / left / top
    const debugToolbarBlock = css.match(/\.debug-toolbar \{\n([\s\S]*?)\n\}/);
    assert.ok(debugToolbarBlock, '应包含 .debug-toolbar 静态样式块');
    assert.match(debugToolbarBlock[1], /background-color:\s*transparent !important;/);
    assert.match(debugToolbarBlock[1], /border-radius:\s*var\(--teriri-overlay-radius\);/);
    assert.match(debugToolbarBlock[1], /border:\s*var\(--teriri-overlay-border\);/);
    assert.match(debugToolbarBlock[1], /box-shadow:\s*var\(--teriri-overlay-shadow-elevated\);/);
    assert.doesNotMatch(debugToolbarBlock[1], /overflow:\s*hidden/);
    assert.doesNotMatch(debugToolbarBlock[1], /backdrop-filter/);
    assert.doesNotMatch(debugToolbarBlock[1], /\b(?:transform|filter|contain|isolation|left|top)\s*:/);

    const debugToolbarBefore = css.match(/\.debug-toolbar::before \{\n([\s\S]*?)\n\}/);
    assert.ok(debugToolbarBefore, '应由 .debug-toolbar::before 承载毛玻璃背景');
    assert.match(debugToolbarBefore[1], /position:\s*absolute;/);
    assert.match(debugToolbarBefore[1], /inset:\s*0;/);
    assert.match(debugToolbarBefore[1], /z-index:\s*-1;/);
    assert.match(debugToolbarBefore[1], /pointer-events:\s*none;/);
    assert.match(debugToolbarBefore[1], /border-radius:\s*inherit;/);
    assert.match(debugToolbarBefore[1], /background-color:\s*var\(--teriri-surface-bg\);/);
    assert.match(debugToolbarBefore[1], /backdrop-filter:\s*var\(--teriri-backdrop-elevated\);/);

    // 3. 查找替换栏与新增浮层具备纯合成层入场动效（无 forwards），调试栏使用纯透明度 teririFadeIn
    assert.match(
      css,
      /div\.monaco-editor \.find-widget,\n\.simple-find-part,\n\.monaco-editor \.parameter-hints-widget,\n\.monaco-editor \.rename-box \{\n  animation: teririFadeBigIn var\(--teriri-duration-quick\) var\(--teriri-easing\);\n\}/,
    );
    assert.match(
      css,
      /\.debug-toolbar \{\n  animation: teririFadeIn var\(--teriri-duration-quick\) var\(--teriri-easing\);\n\}/,
    );

    // 4. 横向与纵向分屏分割线合并映射 --separator-border
    assert.match(
      css,
      /div\.monaco-split-view2\.vertical\.separator-border,\ndiv\.monaco-split-view2\.horizontal\.separator-border \{\n  --separator-border: var\(--teriri-border-color\);\n\}/,
    );

    // 5. prefers-reduced-motion 同步收录全部新增动效浮层选择器
    const reducedOn = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
    assert.ok(reducedOn);
    for (const selector of [
      'div.monaco-editor .find-widget',
      '.simple-find-part',
      '.monaco-editor .parameter-hints-widget',
      '.monaco-editor .rename-box',
      '.debug-toolbar',
    ]) {
      assert.ok(
        reducedOn[0].includes(selector),
        `prefers-reduced-motion 应包含 ${selector}`,
      );
    }

    // 6. 关闭 modules.commandPalette 时完全剔除新增浮层与 reducedMotion 条目
    const cmdOff = generateCss(
      parseConfig(createMapConfigReader({ 'modules.commandPalette': false })),
    );
    assert.doesNotMatch(cmdOff.css, /\.parameter-hints-widget/);
    assert.doesNotMatch(cmdOff.css, /\.rename-box/);
    assert.doesNotMatch(cmdOff.css, /\.debug-toolbar/);
    assert.doesNotMatch(cmdOff.css, /\.simple-find-part/);
    assert.doesNotMatch(cmdOff.css, /div\.monaco-editor \.find-widget/);

    // 7. 关闭 motion.enabled 时仅保留静态样式，不残留入场动画
    const motionOff = generateCss(
      parseConfig(createMapConfigReader({ 'motion.enabled': false })),
    );
    assert.match(motionOff.css, /\.debug-toolbar::before \{/);
    assert.match(motionOff.css, /\.simple-find-part \{/);
    assert.doesNotMatch(motionOff.css, /teririFadeBigIn/);
    assert.doesNotMatch(motionOff.css, /teririFadeIn/);
  });

  it('主侧边栏玻璃表面、四向面板含顶部停靠对齐、失焦标题栏与深色可读性防护应全面生效', () => {
    const defaultResult = generateCss(parseConfig(createMapConfigReader({})));
    const { css } = defaultResult;

    // 1. 主侧边栏表面、左右停靠分隔边框与外缘圆角、标题栏柔化毛玻璃、pane-header 圆角（内容画布无 backdrop-filter）
    const sidebarBlock = css.match(/\.part\.sidebar \{\n([\s\S]*?)\n\}/);
    assert.ok(sidebarBlock, '应存在 .part.sidebar 容器规则');
    assert.match(sidebarBlock[1], /background-color:\s*var\(--teriri-chrome-bg\) !important;/);
    assert.doesNotMatch(sidebarBlock[1], /backdrop-filter/);
    assert.match(
      css,
      /\.part\.sidebar\.left \{\n  border-right: 1px solid var\(--teriri-border-color\);\n  border-top-right-radius: var\(--teriri-radius-sm\);\n\}/,
    );
    assert.match(
      css,
      /\.part\.sidebar\.right \{\n  border-left: 1px solid var\(--teriri-border-color\);\n  border-top-left-radius: var\(--teriri-radius-sm\);\n\}/,
    );
    assert.match(
      css,
      /\.part\.sidebar > \.composite\.title \{\n  background-color: var\(--teriri-chrome-bg\) !important;\n  backdrop-filter: var\(--teriri-backdrop-subtle\);\n  border-bottom: 1px solid var\(--teriri-border-color\);\n\}/,
    );
    assert.match(
      css,
      /\.part\.sidebar \.pane-header \{\n  border-radius: var\(--teriri-list-radius\);\n\}/,
    );

    // 2. 四向面板（含顶部停靠）外层容器统一对齐至 --teriri-radius-sm，同时保留 --teriri-panel-radius 向后兼容
    assert.match(
      css,
      /\.part\.panel\.basepanel\.bottom\.pane-composite-part \{\n  border-top: 1px solid var\(--teriri-border-color\);\n  border-top-left-radius: var\(--teriri-radius-sm\);\n  border-top-right-radius: var\(--teriri-radius-sm\);\n\}/,
    );
    assert.match(
      css,
      /\.part\.panel\.basepanel\.top\.pane-composite-part \{\n  border-bottom: 1px solid var\(--teriri-border-color\);\n  border-bottom-left-radius: var\(--teriri-radius-sm\);\n  border-bottom-right-radius: var\(--teriri-radius-sm\);\n\}/,
    );
    assert.match(
      css,
      /\.part\.panel\.basepanel\.left\.pane-composite-part \{\n  border-right: 1px solid var\(--teriri-border-color\);\n  border-top-right-radius: var\(--teriri-radius-sm\);\n\}/,
    );
    assert.match(
      css,
      /\.part\.panel\.basepanel\.right\.pane-composite-part \{\n  border-left: 1px solid var\(--teriri-border-color\);\n  border-top-left-radius: var\(--teriri-radius-sm\);\n\}/,
    );
    assert.match(css, /--teriri-panel-radius:\s*\d+px;/);

    // 3. 标题栏失焦态变量与 .part.titlebar.inactive::before 规则（高对比度回退原生不透明）
    assert.match(
      css,
      /--teriri-titlebar-inactive-bg:\s*color-mix\(in srgb, var\(--vscode-titleBar-inactiveBackground,/,
    );
    assert.match(
      css,
      /\.part\.titlebar\.inactive::before \{\n  background-color: var\(--teriri-titlebar-inactive-bg, var\(--teriri-titlebar-bg, var\(--teriri-chrome-bg\)\)\);\n\}/,
    );
    for (const selector of ['\\.monaco-workbench\\.hc-black', '\\.monaco-workbench\\.hc-light']) {
      const blockMatch = css.match(new RegExp(`^${selector} \\{\\n([\\s\\S]*?)\\n\\}`, 'm'));
      assert.ok(blockMatch);
      assert.match(
        blockMatch[1],
        /--teriri-titlebar-inactive-bg:\s*var\(--vscode-titleBar-inactiveBackground,/,
      );
      assert.match(blockMatch[1], /--teriri-input-bg:\s*var\(--vscode-input-background,/);
      assert.doesNotMatch(blockMatch[1], /color-mix\(/);
    }

    // 4. 关闭 modules.titleBar 时同步剔除 --teriri-titlebar-inactive-bg
    const noTitleBar = generateCss(
      parseConfig(createMapConfigReader({ 'modules.titleBar': false })),
    );
    assert.doesNotMatch(noTitleBar.css, /--teriri-titlebar-inactive-bg:/);

    // 5. 深色浮层不透明度下限保护（opacity=0 或 ultra-glass 0.12 时均不低于 35%）与温和半透明输入框底色
    for (const opacity of [0, 0.12]) {
      const lowOpacityCss = generateCss(
        parseConfig(createMapConfigReader({ 'visual.opacity': opacity, 'theme.mode': 'dark' })),
      ).css;
      assert.match(
        lowOpacityCss,
        /--teriri-surface-bg:\s*color-mix\(in srgb, var\(--vscode-editorWidget-background, #282c34\) 35%, transparent\);/,
      );
      assert.match(
        lowOpacityCss,
        /--teriri-input-bg:\s*color-mix\(in srgb, var\(--vscode-input-background, #3c3c3c\) 55%, transparent\);/,
      );
    }
  });

  it('高对比度模态遮罩豁免、多编辑器分屏焦点标签页与浅色彩虹光标语义令牌应全面生效', () => {
    // 1. auto / dark / light 三种模式下，模态遮罩均排除高对比度并消费 --teriri-dialog-backdrop-bg，同时高对比度保持 --teriri-overlay-bg: transparent
    for (const mode of ['auto', 'dark', 'light'] as const) {
      const { css } = generateCss(parseConfig(createMapConfigReader({ 'theme.mode': mode })));
      assert.doesNotMatch(css, /^\.monaco-dialog-modal-block \{\n  background-color:/m);
      assert.match(
        css,
        /\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\) \.monaco-dialog-modal-block \{\n  background-color: var\(--teriri-dialog-backdrop-bg\) !important;\n\}/,
      );
      assert.match(css, /--teriri-dialog-backdrop-bg:/);
      for (const selector of ['\\.monaco-workbench\\.hc-black', '\\.monaco-workbench\\.hc-light']) {
        const blockMatch = css.match(new RegExp(`^${selector} \\{\\n([\\s\\S]*?)\\n\\}`, 'm'));
        assert.ok(blockMatch);
        assert.match(blockMatch[1], /--teriri-overlay-bg:\s*transparent;/);
        assert.match(blockMatch[1], /--teriri-dialog-backdrop-bg:/);
        assert.doesNotMatch(blockMatch[1], /color-mix\(/);
      }
    }

    // 2. 多编辑器分屏标签页明确区分聚焦组与非聚焦组
    const defaultCss = generateCss(parseConfig(createMapConfigReader({}))).css;
    assert.match(
      defaultCss,
      /\.editor-group-container\.active \.tabs-container > \.tab\.active \{\n  border-bottom: 1px solid var\(--tab-border-bottom-color\);\n  color: var\(--vscode-tab-activeForeground\);\n  text-shadow: var\(--teriri-text-shadow-active\);\n  box-shadow: inset 0 -6px 16px -16px var\(--tab-border-bottom-color\);\n\}/,
    );
    assert.match(
      defaultCss,
      /\.editor-group-container:not\(\.active\) \.tabs-container > \.tab\.active \{\n  color: var\(--vscode-tab-unfocusedActiveForeground, var\(--vscode-tab-activeForeground\)\);\n  text-shadow: none;\n  box-shadow: none;\n\}/,
    );
    assert.match(
      defaultCss,
      /\.editor-group-container:not\(\.active\) \.tabs-container > \.tab:hover,\n\.editor-group-container:not\(\.active\) \.tabs-container > \.tab\.active:hover \{\n  color: var\(--vscode-tab-unfocusedHoverForeground, var\(--vscode-tab-unfocusedActiveForeground, var\(--vscode-tab-activeForeground\)\)\);\n  text-shadow: none;\n\}/,
    );

    // 3. 浅色彩虹光标语义令牌切换至高对比度深青/深品红，且光标模块不再硬编码 #00e5ff / #ff00ff / rgba(0, 229, 255, 0.75)
    const rainbowAutoCss = generateCss(
      parseConfig(createMapConfigReader({ 'cursor.style': 'rainbow', 'cursor.glow': true })),
    ).css;
    assert.match(
      rainbowAutoCss,
      /\.monaco-workbench\.vs \{[\s\S]*?--teriri-cursor-rainbow-outline:\s*#006d77;[\s\S]*?--teriri-cursor-rainbow-accent:\s*#9d174d;[\s\S]*?--teriri-cursor-rainbow-glow:\s*rgba\(0, 109, 119, 0\.45\);/,
    );
    assert.match(
      rainbowAutoCss,
      /\.monaco-workbench\.vs-dark \{[\s\S]*?--teriri-cursor-rainbow-outline:\s*#00e5ff;[\s\S]*?--teriri-cursor-rainbow-accent:\s*#ff00ff;[\s\S]*?--teriri-cursor-rainbow-glow:\s*rgba\(0, 229, 255, 0\.75\);/,
    );
    const cursorSection = rainbowAutoCss.split('/* === 模块：光标个性化 === */')[1]?.split('/* === ')[0] ?? '';
    assert.doesNotMatch(cursorSection, /#00e5ff/i);
    assert.doesNotMatch(cursorSection, /#ff00ff/i);
    assert.doesNotMatch(cursorSection, /rgba\(0, 229, 255, 0\.75\)/);
    assert.match(
      cursorSection,
      /\.monaco-workbench:not\(\.vs\):not\(\.hc-black\):not\(\.hc-light\) div\.cursor::after \{/,
    );
  });
});
