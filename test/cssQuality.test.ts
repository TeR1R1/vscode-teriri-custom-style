import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { applyPresetToConfig, STYLE_PRESETS } from '../src/config/presets';
import { generateCss } from '../src/styles/generator';
import {
  buildReducedMotionRule,
  LIST_ROW_EXCLUDED_SELECTORS,
} from '../src/styles/modules';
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

/** 不允许出现在 @keyframes 与非 windowTransition 模块 transition 中的布局重排属性 */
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

/** 不允许出现在非 windowTransition 模块 transition 中的主线程重绘属性 */
const FORBIDDEN_TRANSITION_PAINT_PROPS = [
  'color',
  'background-color',
  'border-color',
  'text-shadow',
  'box-shadow',
];

const FORBIDDEN_TRANSITION_PROP_SET = new Set([
  ...FORBIDDEN_KEYFRAME_REFLOW_PROPS,
  ...FORBIDDEN_TRANSITION_PAINT_PROPS,
]);

/**
 * 由内向外循环剥离 CSS 值中的所有函数括号调用（支持嵌套 calc(var(...)) 与含逗号的 cubic-bezier(...) / var(..., ...)）。
 */
function stripCssFunctionCalls(value: string): string {
  let result = value;
  let prev = '';
  while (result !== prev) {
    prev = result;
    result = result.replace(/[a-zA-Z0-9_-]*\([^()]*\)/g, ' ');
  }
  return result;
}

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
 * 先由内向外剥离嵌套括号函数（如 calc(var(...))、cubic-bezier(...)、var(..., ...)），再按顶层逗号拆分多动画列表。
 */
function extractReferencedAnimations(strippedCss: string): Set<string> {
  const referenced = new Set<string>();
  const declRegex = /\banimation(?:-name)?\s*:\s*([^;{}]+);/g;
  let match: RegExpExecArray | null;

  while ((match = declRegex.exec(strippedCss)) !== null) {
    const rawValue = match[1].replace(/!important\b/gi, '').trim();
    const withoutFns = stripCssFunctionCalls(rawValue);
    // 逗号分隔的多组动画声明（函数内部逗号已在剥离函数时清除）
    for (const part of withoutFns.split(',')) {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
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
 * 校验 CSS 中所有 var(--teriri-*) 引用均已在 :root 或 .monaco-workbench 作用域中定义。
 */
function assertTeririVariablesDefined(strippedCss: string, label: string): void {
  const definedVars = new Set<string>();

  // 遍历所有规则块，收集 :root 或 .monaco-workbench 作用域下声明的 --teriri-* 变量
  let cursor = 0;
  let segmentStart = 0;
  const scopeStack: Array<{ isVarScope: boolean }> = [];

  while (cursor < strippedCss.length) {
    const ch = strippedCss[cursor];
    if (ch === '{') {
      const prelude = strippedCss.slice(segmentStart, cursor).trim();
      const isAtRule = prelude.startsWith('@');
      const isVarScope =
        !isAtRule && /(?:^|[\s,+>~])(?::root|\.monaco-workbench)\b/.test(prelude);
      scopeStack.push({ isVarScope });
      segmentStart = cursor + 1;
    } else if (ch === '}') {
      const current = scopeStack.pop();
      if (current?.isVarScope) {
        const blockBody = strippedCss.slice(segmentStart, cursor);
        const defRegex = /(--teriri-[a-zA-Z0-9_-]+)\s*:/g;
        let defMatch: RegExpExecArray | null;
        while ((defMatch = defRegex.exec(blockBody)) !== null) {
          definedVars.add(defMatch[1]);
        }
      }
      segmentStart = cursor + 1;
    }
    cursor += 1;
  }

  const refRegex = /var\(\s*(--teriri-[a-zA-Z0-9_-]+)/g;
  let refMatch: RegExpExecArray | null;
  while ((refMatch = refRegex.exec(strippedCss)) !== null) {
    const varName = refMatch[1];
    assert.ok(
      definedVars.has(varName),
      `${label}：引用了未在 :root 或 .monaco-workbench 中定义的自定义属性 ${varName}`,
    );
  }
}

/**
 * 校验非 windowTransition 模块不将触发布局重排或主线程重绘的属性写入 transition / transition-property。
 */
function assertTransitionsCompositorSafe(strippedCss: string, label: string): void {
  const declRegex = /(?:^|[;{\s])transition(?:-property)?\s*:\s*([^;{}]+);/gi;
  let match: RegExpExecArray | null;

  while ((match = declRegex.exec(strippedCss)) !== null) {
    const rawValue = match[1].replace(/!important\b/gi, '').trim();
    const withoutFns = stripCssFunctionCalls(rawValue);
    for (const part of withoutFns.split(',')) {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
      for (const token of tokens) {
        const lower = token.toLowerCase();
        assert.ok(
          !FORBIDDEN_TRANSITION_PROP_SET.has(lower),
          `${label}：非 windowTransition 模块不应在 transition 中使用非合成层属性 "${lower}"`,
        );
      }
    }
  }
}

/**
 * 校验全部 @keyframes 名称均以 teriri 命名空间开头，避免与宿主或第三方扩展关键帧冲突。
 */
function assertKeyframesPrefixedWithTeriri(
  keyframesBlocks: Map<string, string>,
  label: string,
): void {
  for (const name of keyframesBlocks.keys()) {
    assert.ok(
      name.startsWith('teriri'),
      `${label}：@keyframes ${name} 缺少 teriri 命名空间前缀`,
    );
  }
}

/**
 * 校验在 motion.enabled = false 时不残留任何动效声明（transition / animation / animation-name / will-change），
 * 仅允许显式置空重置规则（如 transition: none、animation: none、will-change: auto）。
 */
function assertNoMotionLeakWhenDisabled(strippedCss: string, label: string): void {
  const declRegex =
    /(?:^|[;{\s])(transition(?:-[a-z-]+)?|animation(?:-[a-z-]+)?|will-change)\s*:\s*([^;{}]+);/gi;
  let match: RegExpExecArray | null;

  while ((match = declRegex.exec(strippedCss)) !== null) {
    const prop = match[1].toLowerCase();
    const normalizedValue = match[2].replace(/!important\b/gi, '').trim().toLowerCase();

    const isAllowedReset =
      ((prop === 'transition' ||
        prop === 'transition-property' ||
        prop === 'animation' ||
        prop === 'animation-name') &&
        normalizedValue === 'none') ||
      (prop === 'will-change' && normalizedValue === 'auto');

    assert.ok(
      isAllowedReset,
      `${label}：关闭动效（motion.enabled = false）后不应残留动效声明 "${prop}: ${match[2].trim()}"`,
    );
  }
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
    assertKeyframesPrefixedWithTeriri(defined, '默认配置');
    assertTeririVariablesDefined(stripped, '默认配置');
    assertTransitionsCompositorSafe(stripped, '默认配置');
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
        label: '静态无动效 + 全模块开启（motion.enabled=false, windowTransition=true, cursor.style=rainbow）',
        config: {
          ...DEFAULT_CONFIG,
          motion: { ...DEFAULT_CONFIG.motion, enabled: false },
          cursor: { ...DEFAULT_CONFIG.cursor, style: 'rainbow', glow: true },
          modules: { ...DEFAULT_CONFIG.modules, windowTransition: true },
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
        assertNoMotionLeakWhenDisabled(stripped, item.label);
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
      assertKeyframesPrefixedWithTeriri(defined, item.label);
      assertTeririVariablesDefined(stripped, item.label);
      if (!item.config.modules.windowTransition) {
        assertTransitionsCompositorSafe(stripped, item.label);
      }
    }
  });

  it('单模块逐一关闭与单模块独立开启矩阵（全部 15 个模块含 titleBar）均应满足完整质量门禁', () => {
    const moduleKeys = Object.keys(DEFAULT_CONFIG.modules) as Array<keyof ModuleToggleConfig>;
    assert.equal(moduleKeys.length, 15, '应覆盖全部 15 个样式模块');
    assert.ok(moduleKeys.includes('titleBar'), '模块矩阵应包含 titleBar 模块');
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
      assertKeyframesPrefixedWithTeriri(defined, item.label);
      assertTeririVariablesDefined(stripped, item.label);
      if (!item.config.modules.windowTransition) {
        assertTransitionsCompositorSafe(stripped, item.label);
      }
    }
  });

  it('校验辅助函数应准确解析嵌套括号多动画并拦截各类破坏性 CSS', () => {
    assert.throws(() => assertCssStructureBalanced('.a { color: red;', '缺括号'));
    assert.throws(() => assertCssStructureBalanced('.a { width: undefined; }', '含undefined'));
    assert.throws(() => assertCssStructureBalanced('.a { opacity: NaN; }', '含NaN'));

    const brokenKf = extractKeyframesBlocks('@keyframes badAnim { from { width: 10px; } to { width: 20px; } }');
    assert.throws(() => assertKeyframesCompositorSafe(brokenKf, '非合成层关键帧'));

    // 嵌套括号函数（calc(var(...))、cubic-bezier(...)、含逗号 var(..., ...)）与多动画列表解析
    const complexAnimCss = [
      '.demo {',
      '  animation: animAlpha calc(var(--teriri-dur) * 2) cubic-bezier(0.22, 1, 0.36, 1) forwards,',
      '    animBeta var(--teriri-shorthand, fallbackToken) ease-in-out;',
      '  animation-name: animGamma, none;',
      '}',
    ].join('\n');
    const extracted = extractReferencedAnimations(complexAnimCss);
    assert.deepEqual(extracted, new Set(['animAlpha', 'animBeta', 'animGamma']));

    // var(--teriri-*) 完整性校验：已定义放行，未定义拦截
    assert.doesNotThrow(() =>
      assertTeririVariablesDefined(
        ':root { --teriri-ok: 8px; } .box { border-radius: var(--teriri-ok); }',
        '合法自定义属性',
      ),
    );
    assert.throws(() =>
      assertTeririVariablesDefined(
        ':root { --teriri-ok: 8px; } .box { border-radius: var(--teriri-missing); }',
        '未定义自定义属性',
      ),
    );

    // transition 重排属性校验：纯合成层属性放行，布局重排属性拦截
    assert.doesNotThrow(() =>
      assertTransitionsCompositorSafe(
        '.box { transition: transform var(--teriri-duration-fast) cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease; }',
        '合成层过渡',
      ),
    );
    assert.throws(() =>
      assertTransitionsCompositorSafe(
        '.box { transition: width 200ms ease, opacity 200ms ease; }',
        '重排 transition',
      ),
    );
    assert.throws(() =>
      assertTransitionsCompositorSafe(
        '.box { transition-property: opacity, padding-left; }',
        '重排 transition-property',
      ),
    );
    assert.throws(() =>
      assertTransitionsCompositorSafe(
        '.box { transition: color 200ms ease, text-shadow 200ms ease; }',
        '重绘 transition',
      ),
    );
    assert.throws(() =>
      assertTransitionsCompositorSafe(
        '.box { transition: background-color 200ms ease, border-color 200ms ease; }',
        '背景与边框重绘 transition',
      ),
    );

    // motion.enabled = false 动效泄漏校验：显式 none/auto 重置放行，真实动效声明拦截
    assert.doesNotThrow(() =>
      assertNoMotionLeakWhenDisabled(
        '.box { transition: none !important; animation: none; will-change: auto; }',
        '合法动效重置',
      ),
    );
    assert.throws(() =>
      assertNoMotionLeakWhenDisabled('.box { transition: opacity 200ms ease; }', 'transition 泄漏'),
    );
    assert.throws(() =>
      assertNoMotionLeakWhenDisabled('.box { animation-name: teririFadeIn; }', 'animation-name 泄漏'),
    );
    assert.throws(() =>
      assertNoMotionLeakWhenDisabled('.box { will-change: transform; }', 'will-change 泄漏'),
    );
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

    // 标题栏模块严禁覆写 -webkit-app-region 拖拽语义或窗口控制按钮热区，且本体不得建立包含块或施加 overflow: hidden / z-index
    assert.doesNotMatch(css, /-webkit-app-region\s*:/);
    assert.doesNotMatch(css, /\.window-controls-container\b/);

    const titleBarMatch = css.match(/\.part\.titlebar \{\n([\s\S]*?)\n\}/);
    assert.ok(titleBarMatch, '应包含 .part.titlebar 静态规则');
    assert.doesNotMatch(titleBarMatch[1], /backdrop-filter/);
    assert.doesNotMatch(titleBarMatch[1], /\b(?:transform|filter|contain|isolation)\s*:/);
    assert.doesNotMatch(titleBarMatch[1], /overflow:\s*hidden/);
    assert.doesNotMatch(titleBarMatch[1], /\bz-index\s*:/);

    // 标题栏菜单按钮悬停态严禁施加 transform 等包含块建立属性
    assert.doesNotMatch(css, /\.part\.titlebar \.menubar-menu-button:hover\b/);

    // 二级/三级子菜单容器本体不得直接声明 backdrop-filter、background-color 或建立包含块属性
    const submenuMatch = css.match(/\.action-item \.monaco-submenu \{\n([\s\S]*?)\n\}/);
    assert.ok(submenuMatch, '应包含 .action-item .monaco-submenu 静态规则');
    assert.doesNotMatch(submenuMatch[1], /backdrop-filter/);
    assert.doesNotMatch(submenuMatch[1], /background-color/);
    assert.doesNotMatch(submenuMatch[1], /\b(?:transform|filter|contain|isolation)\s*:/);

    // 代码操作浮层不得施加 overflow: hidden 裁切子项
    const actionWidgetMatch = css.match(/\.action-widget \{\n([\s\S]*?)\n\}/);
    assert.ok(actionWidgetMatch, '应包含 .action-widget 静态规则');
    assert.doesNotMatch(actionWidgetMatch[1], /overflow:\s*hidden/);

    // 命令面板不得强压内部虚拟列表 max-height，补全框不加外层 padding，移除旧版 .overflowingOverlayWidgets .suggest-details 与 teririFadeOut
    assert.doesNotMatch(css, /div\.quick-input-widget \.quick-input-list \.monaco-list/);
    assert.doesNotMatch(css, /\.overflowingOverlayWidgets \.suggest-details/);
    assert.doesNotMatch(css, /div\.command-center\.hide/);
    assert.doesNotMatch(css, /@keyframes teririFadeOut/);
    const suggestMatch = css.match(
      /\.overflowingContentWidgets \.editor-widget\.suggest-widget,\n\.monaco-editor \.contentWidgets \.editor-widget\.suggest-widget,\n\.overflowingContentWidgets \.suggest-details-container > \.suggest-details,\n\.monaco-editor \.contentWidgets \.suggest-details-container > \.suggest-details \{\n([\s\S]*?)\n\}/,
    );
    assert.ok(suggestMatch, '补全浮层与详情面板应同时覆盖 overflowingContentWidgets 与 contentWidgets');
    assert.doesNotMatch(suggestMatch[1], /\bpadding\s*:/);

    // 标签页激活态 .tab.active 不得声明 animation（激活脉冲归属 .tab.active .tab-label）
    const activeTabBlocks = [...css.matchAll(/\.tabs-container > \.tab\.active \{\n([\s\S]*?)\n\}/g)];
    assert.ok(activeTabBlocks.length > 0, '应包含 .tabs-container > .tab.active 静态规则');
    for (const block of activeTabBlocks) {
      assert.doesNotMatch(block[1], /\banimation\s*:/);
    }
    assert.match(css, /\.tabs-container > \.tab\.active \.tab-label \{\n  animation: teririTabActive/);

    // 编辑器活动行号与粘性滚动头动画不得残留 forwards 持久合成层，且活动行号使用快速档时长
    const activeLineAnimMatch = css.match(
      /div\.active-line-number \{\n  animation:([^\n]+)\n\}/,
    );
    assert.ok(activeLineAnimMatch, '应包含 div.active-line-number 动画规则');
    assert.doesNotMatch(activeLineAnimMatch[1], /\bforwards\b/);
    assert.match(activeLineAnimMatch[1], /--teriri-duration-fast/);

    const stickyAnimMatch = css.match(/div\.sticky-widget \{\n  animation:([^\n]+)\n\}/);
    assert.ok(stickyAnimMatch, '应包含 div.sticky-widget 动画规则');
    assert.doesNotMatch(stickyAnimMatch[1], /\bforwards\b/);

    // 调试浮动工具栏本体严禁施加 overflow: hidden、backdrop-filter 或包含块建立/定位覆写属性，入场动画仅使用纯透明度且无 forwards
    const debugToolbarStatic = css.match(/\.debug-toolbar \{\n([\s\S]*?)\n\}/);
    assert.ok(debugToolbarStatic, '应包含 .debug-toolbar 静态规则');
    assert.doesNotMatch(debugToolbarStatic[1], /overflow:\s*hidden/);
    assert.doesNotMatch(debugToolbarStatic[1], /backdrop-filter/);
    assert.doesNotMatch(debugToolbarStatic[1], /\b(?:transform|filter|contain|isolation|left|top)\s*:/);
    assert.match(css, /\.debug-toolbar::before \{/);
    const debugToolbarAnim = css.match(/\.debug-toolbar \{\n  animation:([^\n]+)\n\}/);
    assert.ok(debugToolbarAnim, '应包含 .debug-toolbar 入场动画规则');
    assert.match(debugToolbarAnim[1], /\bteririFadeIn\b/);
    assert.doesNotMatch(debugToolbarAnim[1], /\bforwards\b/);

    // 主侧边栏整栏容器本体严禁施加 backdrop-filter（仅标题栏施加柔化毛玻璃）
    const sidebarHostMatch = css.match(/\.part\.sidebar \{\n([\s\S]*?)\n\}/);
    assert.ok(sidebarHostMatch, '应包含 .part.sidebar 静态规则');
    assert.doesNotMatch(sidebarHostMatch[1], /backdrop-filter/);
  });

  it('零模糊恒等滤镜真 none 降级、窗口分屏拖拽保护与无障碍列表排除一致性门禁', () => {
    // 1. blur=0 且 brightness=100、saturate=100 时，全部 backdrop-filter 令牌解析为 none 且不出现 blur(0px)
    const zeroBlurConfig: TeririStyleConfig = {
      ...DEFAULT_CONFIG,
      visual: {
        ...DEFAULT_CONFIG.visual,
        blur: 0,
        brightness: 100,
        saturate: 100,
      },
    };
    const zeroBlurCss = generateCss(zeroBlurConfig).css;
    assertCssStructureBalanced(zeroBlurCss, '零模糊配置');
    assert.doesNotMatch(zeroBlurCss, /blur\(0px\)/);
    assert.match(zeroBlurCss, /--teriri-backdrop:\s*none;/);
    assert.match(zeroBlurCss, /--teriri-backdrop-soft:\s*none;/);
    assert.match(zeroBlurCss, /--teriri-backdrop-strong:\s*none;/);

    // 2. 开启窗口过渡与彩虹光标（含光晕）时，验证分屏拖拽保护、后代终端排除、聚焦态彩虹光标无 will-change: opacity、浅色禁用外发光与零硬编码 #00e5ff
    const richConfig: TeririStyleConfig = {
      ...DEFAULT_CONFIG,
      modules: { ...DEFAULT_CONFIG.modules, windowTransition: true },
      cursor: { ...DEFAULT_CONFIG.cursor, style: 'rainbow', glow: true },
    };
    const richCss = generateCss(richConfig).css;
    assertCssStructureBalanced(richCss, '窗口过渡+彩虹光标');
    assert.match(
      richCss,
      /\.monaco-workbench:not\(:has\(\.monaco-sash\.active\)\) \.split-view-container > \.split-view-view:not\(:has\(\.terminal-outer-container, \.terminal-editor\)\)/,
    );
    assert.match(richCss, /\.monaco-editor\.focused \.cursors-layer/);
    assert.doesNotMatch(richCss, /will-change:\s*opacity/);
    const cursorSection = richCss.split('/* === 模块：光标个性化 === */')[1]?.split('/* === ')[0] ?? '';
    assert.doesNotMatch(cursorSection, /#00e5ff/i);
    assert.match(
      cursorSection,
      /\.monaco-workbench:not\(\.vs\):not\(\.hc-black\):not\(\.hc-light\) div\.cursor::after \{/,
    );

    // 3. 无障碍降级规则与 scrollbar 14 项排除清单完全一致且无裸 .monaco-list-row
    assert.equal(LIST_ROW_EXCLUDED_SELECTORS.length, 14);
    const reducedCss = buildReducedMotionRule(richConfig);
    assert.doesNotMatch(reducedCss, /^\s*\.monaco-list-row,\s*$/m);
    for (const excluded of LIST_ROW_EXCLUDED_SELECTORS) {
      assert.ok(
        reducedCss.includes(excluded),
        `reducedMotion 应包含排除选择器 ${excluded}`,
      );
    }
  });
});
