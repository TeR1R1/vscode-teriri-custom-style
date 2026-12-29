import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { applyPresetToConfig, STYLE_PRESETS } from '../src/config/presets';
import { generateCss } from '../src/styles/generator';
import { ModuleToggleConfig, TeririStyleConfig } from '../src/types';

/** CSS 动画简写中的非名称关键字集合 */
const ANIMATION_KEYWORDS = new Set([
  'none',
  'initial',
  'inherit',
  'unset',
  'revert',
  'normal',
  'reverse',
  'alternate',
  'alternate-reverse',
  'forwards',
  'backwards',
  'both',
  'running',
  'paused',
  'infinite',
  'linear',
  'ease',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'step-start',
  'step-end',
]);

/** 不允许出现在 @keyframes 中的触发布局重排的非合成层属性 */
const FORBIDDEN_KEYFRAME_REFLOW_PROPS = [
  'width',
  'height',
  'top',
  'left',
  'right',
  'bottom',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
];

/**
 * 剥离注释与字符串并校验括号、注释、引号配平及无非法值。
 */
function assertCssStructureBalanced(css: string, label: string): string {
  let braceDepth = 0;
  let parenDepth = 0;
  let inComment = false;
  let quoteChar: string | null = null;
  let stripped = '';

  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    const next = css[i + 1];

    if (inComment) {
      if (ch === '*' && next === '/') {
        inComment = false;
        i += 1;
      }
      continue;
    }

    if (quoteChar) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quoteChar) {
        quoteChar = null;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      inComment = true;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quoteChar = ch;
      continue;
    }

    stripped += ch;

    if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth -= 1;
      assert.ok(braceDepth >= 0, `${label}：出现多余的右大括号 "}"`);
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      assert.ok(parenDepth >= 0, `${label}：出现多余的右圆括号 ")"`);
    }
  }

  assert.equal(inComment, false, `${label}：存在未闭合的注释 /* ... */`);
  assert.equal(quoteChar, null, `${label}：存在未闭合的引号 ${quoteChar ?? ''}`);
  assert.equal(braceDepth, 0, `${label}：大括号 "{}" 未配平`);
  assert.equal(parenDepth, 0, `${label}：圆括号 "()" 未配平`);
  assert.ok(!/\b(?:undefined|NaN)\b/.test(stripped), `${label}：包含 undefined 或 NaN`);
  assert.ok(!/;\s*;/.test(stripped), `${label}：包含连续空分号 ";;"`);
  assert.ok(!/<\/style/i.test(css), `${label}：包含非法 </style> 标签`);

  return stripped;
}

/**
 * 提取 CSS 中所有 @keyframes 名称及其完整块体。
 */
function extractKeyframesBlocks(strippedCss: string): Map<string, string> {
  const blocks = new Map<string, string>();
  const regex = /@keyframes\s+([a-zA-Z0-9_-]+)\s*\{/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(strippedCss)) !== null) {
    const name = match[1];
    const startIdx = match.index + match[0].length;
    let depth = 1;
    let cursor = startIdx;
    while (cursor < strippedCss.length && depth > 0) {
      if (strippedCss[cursor] === '{') {
        depth += 1;
      } else if (strippedCss[cursor] === '}') {
        depth -= 1;
      }
      cursor += 1;
    }
    blocks.set(name, strippedCss.slice(startIdx, cursor - 1));
  }

  return blocks;
}

/**
 * 提取 CSS 中所有 animation / animation-name 引用的关键帧名称。
 */
function extractReferencedAnimations(strippedCss: string): Set<string> {
  const referenced = new Set<string>();
  const declRegex = /\banimation(?:-name)?\s*:\s*([^;{}]+);/g;
  let match: RegExpExecArray | null;

  while ((match = declRegex.exec(strippedCss)) !== null) {
    const rawValue = match[1].replace(/!important\b/g, '').trim();
    // 逗号分隔的多组动画声明
    for (const part of rawValue.split(',')) {
      // 移除函数调用（如 var(...), cubic-bezier(...), steps(...)）
      const withoutFns = part.replace(/[a-zA-Z0-9_-]+\([^()]*\)/g, ' ');
      const tokens = withoutFns.trim().split(/\s+/).filter(Boolean);
      for (const token of tokens) {
        if (/^-?\d+(\.\d+)?(ms|s)?$/.test(token)) {
          continue;
        }
        if (ANIMATION_KEYWORDS.has(token.toLowerCase())) {
          continue;
        }
        if (/^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(token)) {
          referenced.add(token);
        }
      }
    }
  }

  return referenced;
}

/**
 * 校验所有 @keyframes 块中不包含触发布局重排的非合成层属性。
 */
function assertKeyframesCompositorSafe(
  keyframesBlocks: Map<string, string>,
  label: string,
): void {
  const forbiddenPattern = new RegExp(
    `(?:^|[;{\\s])(${FORBIDDEN_KEYFRAME_REFLOW_PROPS.join('|')})\\s*:`,
    'i',
  );

  for (const [name, body] of keyframesBlocks.entries()) {
    const match = forbiddenPattern.exec(body);
    assert.equal(
      match,
      null,
      `${label}：@keyframes ${name} 不应包含触发重排的非合成层属性 "${match?.[1] ?? ''}"`,
    );
  }
}

describe('CSS 结构完整性、关键帧引用与非合成层动画回归门禁（styles/generator）', () => {
  it('默认配置生成的 CSS 应严格满足语法配平、关键帧全引用（无孤立定义）与合成层安全门禁', () => {
    const { css } = generateCss(DEFAULT_CONFIG);
    const stripped = assertCssStructureBalanced(css, '默认配置');
    const defined = extractKeyframesBlocks(stripped);
    const referenced = extractReferencedAnimations(stripped);

    assert.ok(defined.size > 0, '默认配置应包含关键帧定义');
    for (const ref of referenced) {
      assert.ok(defined.has(ref), `默认配置引用了未定义的 @keyframes：${ref}`);
    }
    for (const def of defined.keys()) {
      assert.ok(referenced.has(def), `默认配置存在未被引用的孤立 @keyframes：${def}`);
    }
    assertKeyframesCompositorSafe(defined, '默认配置');
  });

  it('全部内置预设、标签页动效风格、主题模式、光标风格及边界参数均应通过结构与关键帧门禁', () => {
    const cases: Array<{ label: string; config: TeririStyleConfig; checkOrphans?: boolean }> = [
      ...STYLE_PRESETS.map((preset) => ({
        label: `预设:${preset.id}`,
        config: applyPresetToConfig(DEFAULT_CONFIG, preset),
        checkOrphans: true,
      })),
      {
        label: '标签页:scale + 浅色主题',
        config: {
          ...DEFAULT_CONFIG,
          motion: { ...DEFAULT_CONFIG.motion, tabStyle: 'scale' },
          theme: { mode: 'light' },
        },
        checkOrphans: true,
      },
      {
        label: '标签页:slide + 深色主题 + 彩虹光晕光标 + Emoji',
        config: {
          ...DEFAULT_CONFIG,
          motion: { ...DEFAULT_CONFIG.motion, tabStyle: 'slide', easing: 'bouncy' },
          theme: { mode: 'dark' },
          cursor: { style: 'rainbow', width: 8, glow: true, color: '#ff00ff' },
          sidebar: { showEmojiIndicator: true },
          modules: { ...DEFAULT_CONFIG.modules, windowTransition: true },
        },
        checkOrphans: true,
      },
      {
        label: '最小边界参数（blur=0, opacity=0, radius=0, durationScale=0.2）',
        config: {
          ...DEFAULT_CONFIG,
          visual: {
            blur: 0,
            opacity: 0,
            brightness: 50,
            saturate: 50,
            borderRadius: 0,
            listRowBorderRadius: 0,
          },
          motion: {
            ...DEFAULT_CONFIG.motion,
            durationScale: 0.2,
            baseDuration: 50,
          },
        },
        checkOrphans: true,
      },
      {
        label: '静态无动效（motion.enabled=false）',
        config: {
          ...DEFAULT_CONFIG,
          motion: { ...DEFAULT_CONFIG.motion, enabled: false },
        },
      },
      {
        label: '静态无动效 + 彩虹光标（motion.enabled=false, cursor.style=rainbow）',
        config: {
          ...DEFAULT_CONFIG,
          motion: { ...DEFAULT_CONFIG.motion, enabled: false },
          cursor: { ...DEFAULT_CONFIG.cursor, style: 'rainbow', glow: true },
        },
      },
    ];

    for (const item of cases) {
      const { css } = generateCss(item.config);
      const stripped = assertCssStructureBalanced(css, item.label);
      const defined = extractKeyframesBlocks(stripped);
      const referenced = extractReferencedAnimations(stripped);

      if (!item.config.motion.enabled) {
        assert.equal(
          defined.size,
          0,
          `${item.label} 关闭动效后不应输出任何 @keyframes（实际：${[...defined.keys()].join(', ')}）`,
        );
      }

      for (const ref of referenced) {
        assert.ok(defined.has(ref), `${item.label} 引用了未定义的 @keyframes：${ref}`);
      }
      if (item.checkOrphans) {
        for (const def of defined.keys()) {
          assert.ok(referenced.has(def), `${item.label} 存在未被引用的孤立 @keyframes：${def}`);
        }
      }
      assertKeyframesCompositorSafe(defined, item.label);
    }
  });

  it('单模块逐一关闭与单模块独立开启矩阵下均应满足零孤立 @keyframes 与全定义引用门禁', () => {
    const moduleKeys = Object.keys(DEFAULT_CONFIG.modules) as Array<keyof ModuleToggleConfig>;
    const allModulesOff: ModuleToggleConfig = {
      ...DEFAULT_CONFIG.modules,
      glassmorphism: false,
      sidebar: false,
      editor: false,
      tabs: false,
      commandPalette: false,
      statusBar: false,
      activityBar: false,
      notifications: false,
      menus: false,
      scrollbar: false,
      panel: false,
      auxiliaryBar: false,
      dialogs: false,
      titleBar: false,
      windowTransition: false,
    };
    const allModulesOn: ModuleToggleConfig = {
      ...DEFAULT_CONFIG.modules,
      glassmorphism: true,
      sidebar: true,
      editor: true,
      tabs: true,
      commandPalette: true,
      statusBar: true,
      activityBar: true,
      notifications: true,
      menus: true,
      scrollbar: true,
      panel: true,
      auxiliaryBar: true,
      dialogs: true,
      titleBar: true,
      windowTransition: true,
    };

    const matrixCases: Array<{ label: string; config: TeririStyleConfig }> = [
      {
        label: '全模块关闭 + 默认光标',
        config: {
          ...DEFAULT_CONFIG,
          modules: allModulesOff,
          cursor: { ...DEFAULT_CONFIG.cursor, style: 'default' as const },
        },
      },
      ...moduleKeys.map((key) => ({
        label: `仅开启单模块:${key}`,
        config: {
          ...DEFAULT_CONFIG,
          modules: { ...allModulesOff, [key]: true },
          cursor: { ...DEFAULT_CONFIG.cursor, style: 'default' as const },
        },
      })),
      ...moduleKeys.map((key) => ({
        label: `仅关闭单模块:${key}`,
        config: {
          ...DEFAULT_CONFIG,
          modules: { ...allModulesOn, [key]: false },
          cursor: { ...DEFAULT_CONFIG.cursor, style: 'default' as const },
        },
      })),
    ];

    for (const item of matrixCases) {
      const { css } = generateCss(item.config);
      const stripped = assertCssStructureBalanced(css, item.label);
      const defined = extractKeyframesBlocks(stripped);
      const referenced = extractReferencedAnimations(stripped);

      for (const ref of referenced) {
        assert.ok(defined.has(ref), `${item.label} 引用了未定义的 @keyframes：${ref}`);
      }
      for (const def of defined.keys()) {
        assert.ok(referenced.has(def), `${item.label} 存在未被引用的孤立 @keyframes：${def}`);
      }
      assertKeyframesCompositorSafe(defined, item.label);
    }
  });

  it('校验辅助函数在遇到破坏性 CSS（括号失配、未定义关键帧、重排关键帧）时应准确拦截', () => {
    assert.throws(() => assertCssStructureBalanced('.a { color: red;', '缺括号'));
    assert.throws(() => assertCssStructureBalanced('.a { width: undefined; }', '含undefined'));
    assert.throws(() => assertCssStructureBalanced('.a { opacity: NaN; }', '含NaN'));

    const brokenKf = extractKeyframesBlocks('@keyframes badAnim { from { width: 10px; } to { width: 20px; } }');
    assert.throws(() => assertKeyframesCompositorSafe(brokenKf, '非合成层关键帧'));
  });

  it('默认配置应满足浮层包含块安全、零失效类名与命令面板高度约束质量门禁', () => {
    const { css } = generateCss(DEFAULT_CONFIG);

    // 不得残留失效的 .composite-viewlet 选择器
    assert.doesNotMatch(css, /\.composite-viewlet\b/);

    // Peek 视图容器不得包含 overflow: hidden，且 .body 自身不得直接声明 backdrop-filter 或建立包含块属性
    const peekMatch = css.match(/\.peekview-widget \{\n([\s\S]*?)\n\}/);
    assert.ok(peekMatch, '应包含 .peekview-widget 静态规则');
    assert.doesNotMatch(peekMatch[1], /overflow:\s*hidden/);

    const peekBodyMatch = css.match(/\.peekview-widget \.body \{\n([\s\S]*?)\n\}/);
    assert.ok(peekBodyMatch, '应包含 .peekview-widget .body 静态规则');
    assert.doesNotMatch(peekBodyMatch[1], /backdrop-filter/);
    assert.doesNotMatch(peekBodyMatch[1], /\b(?:transform|filter|contain|isolation)\s*:/);

    // 右键菜单主容器自身不得直接声明 backdrop-filter 或建立包含块属性
    const menuMatch = css.match(/\.monaco-menu-container \{\n([\s\S]*?)\n\}/);
    assert.ok(menuMatch, '应包含 .monaco-menu-container 静态规则');
    assert.doesNotMatch(menuMatch[1], /backdrop-filter/);
    assert.doesNotMatch(menuMatch[1], /\b(?:transform|filter|contain|isolation)\s*:/);

    // 弹窗通知应具备内部列表透明重置且无广谱 div 透明选择器
    assert.match(css, /\.notifications-toasts \.notification-toast \.notifications-list-container/);
    assert.doesNotMatch(css, /\.notifications-toasts \.notification-toast div \{/);

    // 命令面板应具备 max-height 视口高度约束
    const quickInputMatch = css.match(/div\.quick-input-widget \{\n([\s\S]*?)\n\}/);
    assert.ok(quickInputMatch, '应包含 div.quick-input-widget 静态规则');
    assert.match(quickInputMatch[1], /max-height:\s*calc\(/);

    // 标题栏模块严禁覆写 -webkit-app-region 拖拽语义或窗口控制按钮热区
    assert.doesNotMatch(css, /-webkit-app-region\s*:/);
    assert.doesNotMatch(css, /\.window-controls-container\b/);

    // 代码操作浮层不得施加 overflow: hidden 裁切子项
    const actionWidgetMatch = css.match(/\.action-widget \{\n([\s\S]*?)\n\}/);
    assert.ok(actionWidgetMatch, '应包含 .action-widget 静态规则');
    assert.doesNotMatch(actionWidgetMatch[1], /overflow:\s*hidden/);
  });
});
