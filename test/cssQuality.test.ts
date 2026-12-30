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

/** 不允许出现在 @keyframes 中的主线程重绘（Paint）属性 */
const FORBIDDEN_KEYFRAME_PAINT_PROPS = [
  'box-shadow',
  'text-shadow',
  'color',
  'background',
  'background-color',
  'border',
  'border-color',
  'outline',
  'outline-color',
];

const FORBIDDEN_KEYFRAME_PROPS = [
  ...FORBIDDEN_KEYFRAME_REFLOW_PROPS,
  ...FORBIDDEN_KEYFRAME_PAINT_PROPS,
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
 * 规范化 CSS 选择器中的空白字符（折叠连续空白并清除括号内侧多余空格），便于跨模块精确比对。
 */
function normalizeCssSelector(selector: string): string {
  return selector
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

/**
 * 按顶层逗号拆分选择器列表（忽略圆括号与方括号内部的逗号），并对每个选择器做空白规范化。
 */
function splitTopLevelSelectors(prelude: string): string[] {
  const selectors: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let start = 0;

  for (let i = 0; i < prelude.length; i += 1) {
    const ch = prelude[i];
    if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      const normalized = normalizeCssSelector(prelude.slice(start, i));
      if (normalized) {
        selectors.push(normalized);
      }
      start = i + 1;
    }
  }

  const tail = normalizeCssSelector(prelude.slice(start));
  if (tail) {
    selectors.push(tail);
  }
  return selectors;
}

/**
 * 提取 CSS 中所有匹配指定顶层选择器的规则块体（遍历全部匹配块，避免仅检查首个规则块）。
 */
function extractTopLevelRuleBodies(
  strippedCss: string,
  targetSelector: string,
): string[] {
  const normalizedTarget = normalizeCssSelector(targetSelector);
  const bodies: string[] = [];
  let cursor = 0;
  let segmentStart = 0;
  const stack: Array<{ prelude: string; bodyStart: number }> = [];

  while (cursor < strippedCss.length) {
    const ch = strippedCss[cursor];
    if (ch === '{') {
      const prelude = strippedCss.slice(segmentStart, cursor).trim();
      stack.push({ prelude, bodyStart: cursor + 1 });
      segmentStart = cursor + 1;
    } else if (ch === '}') {
      const current = stack.pop();
      if (current && stack.length === 0 && !current.prelude.startsWith('@')) {
        const selectors = splitTopLevelSelectors(current.prelude);
        if (selectors.includes(normalizedTarget)) {
          bodies.push(strippedCss.slice(current.bodyStart, cursor));
        }
      }
      segmentStart = cursor + 1;
    }
    cursor += 1;
  }

  return bodies;
}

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
  const declRegex = /\banimation(?:-name)?\s*:\s*([^;{}]+)(?=[;}]|$)/g;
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
 * 校验 CSS 中所有 var(--teriri-*) 引用均已在顶层精确 :root 或 .monaco-workbench 作用域中定义。
 */
function assertTeririVariablesDefined(strippedCss: string, label: string): void {
  const definedVars = new Set<string>();

  // 遍历所有顶层规则块，仅收集精确 :root 或 .monaco-workbench 作用域下声明的 --teriri-* 变量
  let cursor = 0;
  let segmentStart = 0;
  const scopeStack: Array<{ isVarScope: boolean }> = [];

  while (cursor < strippedCss.length) {
    const ch = strippedCss[cursor];
    if (ch === '{') {
      const prelude = strippedCss.slice(segmentStart, cursor).trim();
      const isAtRule = prelude.startsWith('@');
      const isTopLevel = scopeStack.length === 0;
      const isVarScope =
        isTopLevel &&
        !isAtRule &&
        splitTopLevelSelectors(prelude).some(
          (selector) => selector === ':root' || selector === '.monaco-workbench',
        );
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
  const declRegex = /(?:^|[;{\s])transition(?:-property)?\s*:\s*([^;{}]+)(?=[;}]|$)/gi;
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
    /(?:^|[;{\s])(transition(?:-[a-z-]+)?|animation(?:-[a-z-]+)?|will-change)\s*:\s*([^;{}]+)(?=[;}]|$)/gi;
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
 * 校验所有 @keyframes 块中不包含触发布局重排或主线程重绘（Paint）的非合成层属性。
 */
function assertKeyframesCompositorSafe(
  keyframesBlocks: Map<string, string>,
  label: string,
): void {
  const forbiddenPattern = new RegExp(
    `(?:^|[;{\\s])(${FORBIDDEN_KEYFRAME_PROPS.join('|')})\\s*:`,
    'i',
  );

  for (const [name, body] of keyframesBlocks.entries()) {
    const match = forbiddenPattern.exec(body);
    assert.equal(
      match,
      null,
      `${label}：@keyframes ${name} 不应包含触发重排或重绘的非合成层属性 "${match?.[1] ?? ''}"`,
    );
  }
}

/**
 * 将主样式中带有状态伪类或高对比度主题守卫的动效选择器映射为其对应的无障碍降级基础选择器。
 */
function normalizeAnimatedSelectorForReducedMotion(selector: string): string {
  return selector
    // 资源管理器 Emoji 指示器：.monaco-list-row.selected / :hover 由无状态基选择器统一降级
    .replace(
      /(\.monaco-list-row)(?:\.selected|:hover)(?=\s+span\.monaco-icon-name-container::after$)/,
      '$1',
    )
    // 上下文浮层定位属性后缀：:is(...)[style*="..."] 由基础 .context-view.monaco-component:not(...) 统一降级
    .replace(/:is\([^)]*\)\[style\*=[^\]]*\]$/, '')
    // 彩虹光标高对比度与块状样式守卫：由 .monaco-editor.focused .cursors-layer > div.cursor::before 统一降级
    .replace(
      /^\.monaco-workbench:not\(\.hc-black\):not\(\.hc-light\)\s+(?=\.monaco-editor\.focused \.cursors-layer)/,
      '',
    )
    .replace(
      /(\.cursors-layer)(?::not\(\.cursor-block-outline-style\)|\.cursor-block-outline-style)/,
      '$1',
    );
}

/**
 * 校验主样式中所有启用动效（非 none 重置）的选择器均被 @media (prefers-reduced-motion: reduce) 同步覆盖。
 */
function assertReducedMotionSync(strippedCss: string, label: string): void {
  const reducedSelectors = new Set<string>();
  const animatedSelectors = new Set<string>();
  const activeMotionDeclRegex =
    /(?:^|[;{\s])(animation|animation-name|transition|transition-property)\s*:\s*([^;{}]+)(?=[;}]|$)/gi;

  let cursor = 0;
  let segmentStart = 0;
  const stack: Array<{ prelude: string; bodyStart: number }> = [];

  while (cursor < strippedCss.length) {
    const ch = strippedCss[cursor];
    if (ch === '{') {
      const prelude = strippedCss.slice(segmentStart, cursor).trim();
      stack.push({ prelude, bodyStart: cursor + 1 });
      segmentStart = cursor + 1;
    } else if (ch === '}') {
      const current = stack.pop();
      if (current && stack.length === 0) {
        const blockBody = strippedCss.slice(current.bodyStart, cursor);
        if (/^@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)$/i.test(current.prelude)) {
          // 解析 @media (prefers-reduced-motion: reduce) 内部规则块，收集声明了降级时长的选择器
          let innerCursor = 0;
          let innerStart = 0;
          let innerPrelude = '';
          let innerDepth = 0;
          while (innerCursor < blockBody.length) {
            const innerCh = blockBody[innerCursor];
            if (innerCh === '{') {
              if (innerDepth === 0) {
                innerPrelude = blockBody.slice(innerStart, innerCursor).trim();
                innerStart = innerCursor + 1;
              }
              innerDepth += 1;
            } else if (innerCh === '}') {
              innerDepth -= 1;
              if (innerDepth === 0) {
                const innerBody = blockBody.slice(innerStart, innerCursor);
                if (/(?:animation|transition)-duration\s*:/i.test(innerBody)) {
                  for (const sel of splitTopLevelSelectors(innerPrelude)) {
                    reducedSelectors.add(sel);
                  }
                }
                innerStart = innerCursor + 1;
              }
            }
            innerCursor += 1;
          }
        } else if (!current.prelude.startsWith('@')) {
          activeMotionDeclRegex.lastIndex = 0;
          let hasActiveMotion = false;
          let match: RegExpExecArray | null;
          while ((match = activeMotionDeclRegex.exec(blockBody)) !== null) {
            const value = match[2].replace(/!important\b/gi, '').trim().toLowerCase();
            if (value !== 'none') {
              hasActiveMotion = true;
              break;
            }
          }
          if (hasActiveMotion) {
            for (const sel of splitTopLevelSelectors(current.prelude)) {
              animatedSelectors.add(sel);
            }
          }
        }
      }
      segmentStart = cursor + 1;
    }
    cursor += 1;
  }

  for (const selector of animatedSelectors) {
    const baseSelector = normalizeAnimatedSelectorForReducedMotion(selector);
    assert.ok(
      reducedSelectors.has(selector) || reducedSelectors.has(baseSelector),
      `${label}：动效选择器 "${selector}" 未在 @media (prefers-reduced-motion: reduce) 中同步降级`,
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
    assertReducedMotionSync(stripped, '默认配置');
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
      if (item.config.motion.enabled && item.config.motion.respectReducedMotion) {
        assertReducedMotionSync(stripped, item.label);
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
      assertReducedMotionSync(stripped, item.label);
    }
  });

  it('校验辅助函数应准确解析嵌套括号多动画并拦截各类破坏性 CSS', () => {
    assert.throws(() => assertCssStructureBalanced('.a { color: red;', '缺括号'));
    assert.throws(() => assertCssStructureBalanced('.a { width: undefined; }', '含undefined'));
    assert.throws(() => assertCssStructureBalanced('.a { opacity: NaN; }', '含NaN'));

    const brokenKf = extractKeyframesBlocks('@keyframes badAnim { from { width: 10px; } to { width: 20px; } }');
    assert.throws(() => assertKeyframesCompositorSafe(brokenKf, '非合成层关键帧'));

    // @keyframes 重绘（Paint）属性拦截：box-shadow / text-shadow / color / background-color / border-color / outline
    for (const paintProp of [
      'box-shadow: 0 0 4px #000',
      'text-shadow: 0 0 2px #fff',
      'color: #fff',
      'background: #000',
      'background-color: #111',
      'border: 1px solid #fff',
      'border-color: #fff',
      'outline: 1px solid #fff',
      'outline-color: #fff',
    ]) {
      const paintKf = extractKeyframesBlocks(
        `@keyframes teririPaintBad { from { ${paintProp}; } to { opacity: 1; } }`,
      );
      assert.throws(
        () => assertKeyframesCompositorSafe(paintKf, `关键帧重绘:${paintProp}`),
        `应拦截 @keyframes 中的重绘属性：${paintProp}`,
      );
    }

    // 嵌套括号函数（calc(var(...))、cubic-bezier(...)、含逗号 var(..., ...)）与多动画列表解析（含无分号尾声明）
    const complexAnimCss = [
      '.demo {',
      '  animation: animAlpha calc(var(--teriri-dur) * 2) cubic-bezier(0.22, 1, 0.36, 1) forwards,',
      '    animBeta var(--teriri-shorthand, fallbackToken) ease-in-out;',
      '  animation-name: animGamma, none',
      '}',
      '.no-semicolon { animation: animNoSemi 200ms ease }',
    ].join('\n');
    const extracted = extractReferencedAnimations(complexAnimCss);
    assert.deepEqual(extracted, new Set(['animAlpha', 'animBeta', 'animGamma', 'animNoSemi']));

    // var(--teriri-*) 完整性校验：仅顶层精确 :root 或 .monaco-workbench 定义放行，非全局/子选择器/媒体查询块拦截
    assert.doesNotThrow(() =>
      assertTeririVariablesDefined(
        ':root { --teriri-ok: 8px; } .box { border-radius: var(--teriri-ok); }',
        '合法自定义属性',
      ),
    );
    assert.doesNotThrow(() =>
      assertTeririVariablesDefined(
        ':root, .monaco-workbench { --teriri-wb: 6px; } .box { border-radius: var(--teriri-wb); }',
        '合法多选择器顶层定义',
      ),
    );
    assert.throws(() =>
      assertTeririVariablesDefined(
        ':root { --teriri-ok: 8px; } .box { border-radius: var(--teriri-missing); }',
        '未定义自定义属性',
      ),
    );
    assert.throws(() =>
      assertTeririVariablesDefined(
        '.monaco-workbench.hc-black { --teriri-hc-only: 4px; } .box { border-radius: var(--teriri-hc-only); }',
        '高对比度修饰类不得视为全局定义',
      ),
    );
    assert.throws(() =>
      assertTeririVariablesDefined(
        '.monaco-workbench .child { --teriri-child-only: 4px; } .box { border-radius: var(--teriri-child-only); }',
        '后代选择器不得视为全局定义',
      ),
    );
    assert.throws(() =>
      assertTeririVariablesDefined(
        '@media (prefers-reduced-motion: reduce) { :root { --teriri-media-only: 1ms; } } .box { transition-duration: var(--teriri-media-only); }',
        '媒体查询内定义不得视为全局定义',
      ),
    );

    // transition 重排与重绘属性校验：纯合成层属性放行，布局重排/重绘属性及无分号尾声明均拦截
    assert.doesNotThrow(() =>
      assertTransitionsCompositorSafe(
        '.box { transition: transform var(--teriri-duration-fast) cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease }',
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
        '.box { transition: height 200ms ease }',
        '无分号尾声明重排 transition',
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

    // motion.enabled = false 动效泄漏校验：显式 none/auto 重置放行，真实动效声明（含无分号尾声明）拦截
    assert.doesNotThrow(() =>
      assertNoMotionLeakWhenDisabled(
        '.box { transition: none !important; animation: none; will-change: auto }',
        '合法动效重置',
      ),
    );
    assert.throws(() =>
      assertNoMotionLeakWhenDisabled('.box { transition: opacity 200ms ease; }', 'transition 泄漏'),
    );
    assert.throws(() =>
      assertNoMotionLeakWhenDisabled('.box { transition: opacity 200ms ease }', '无分号 transition 泄漏'),
    );
    assert.throws(() =>
      assertNoMotionLeakWhenDisabled('.box { animation-name: teririFadeIn; }', 'animation-name 泄漏'),
    );
    assert.throws(() =>
      assertNoMotionLeakWhenDisabled('.box { will-change: transform }', '无分号 will-change 泄漏'),
    );

    // 多规则块顶层选择器提取应覆盖后续规则块，防止首块绕过
    const multiBlockCss = [
      '.monaco-menu-container { border-radius: 8px; }',
      '.monaco-menu-container { backdrop-filter: blur(12px); }',
    ].join('\n');
    const extractedMenuBodies = extractTopLevelRuleBodies(multiBlockCss, '.monaco-menu-container');
    assert.equal(extractedMenuBodies.length, 2);
    assert.match(extractedMenuBodies[1], /backdrop-filter/);

    // prefers-reduced-motion 同步门禁：已覆盖放行，漏覆盖拦截
    assert.doesNotThrow(() =>
      assertReducedMotionSync(
        '.demo { animation: teririFadeIn 200ms ease; } @media (prefers-reduced-motion: reduce) { .demo { animation-duration: 0.01ms !important; } }',
        '已覆盖动效选择器',
      ),
    );
    assert.throws(() =>
      assertReducedMotionSync(
        '.demo { animation: teririFadeIn 200ms ease; } @media (prefers-reduced-motion: reduce) { .other { animation-duration: 0.01ms !important; } }',
        '漏覆盖动效选择器',
      ),
    );
  });

  it('默认配置应满足浮层包含块安全、零失效类名与命令面板高度约束质量门禁', () => {
    const { css } = generateCss(DEFAULT_CONFIG);
    const stripped = assertCssStructureBalanced(css, '默认配置浮层门禁');

    // 不得残留失效的 .composite-viewlet 选择器
    assert.doesNotMatch(css, /\.composite-viewlet\b/);

    // Peek 视图容器全部顶层规则块均不得包含 overflow: hidden，且 .body 全部顶层规则块不得直接声明 backdrop-filter 或建立包含块属性
    const peekBodies = extractTopLevelRuleBodies(stripped, '.peekview-widget');
    assert.ok(peekBodies.length > 0, '应包含 .peekview-widget 顶层规则块');
    for (const body of peekBodies) {
      assert.doesNotMatch(body, /overflow:\s*hidden/);
    }

    const peekBodyBlocks = extractTopLevelRuleBodies(stripped, '.peekview-widget .body');
    assert.ok(peekBodyBlocks.length > 0, '应包含 .peekview-widget .body 顶层规则块');
    for (const body of peekBodyBlocks) {
      assert.doesNotMatch(body, /backdrop-filter/);
      assert.doesNotMatch(body, /\b(?:transform|filter|contain|isolation)\s*:/);
    }

    // 右键菜单主容器全部顶层规则块均不得直接声明 backdrop-filter 或建立包含块属性
    const menuBodies = extractTopLevelRuleBodies(stripped, '.monaco-menu-container');
    assert.ok(menuBodies.length > 0, '应包含 .monaco-menu-container 顶层规则块');
    for (const body of menuBodies) {
      assert.doesNotMatch(body, /backdrop-filter/);
      assert.doesNotMatch(body, /\b(?:transform|filter|contain|isolation)\s*:/);
    }

    // 弹窗通知应具备内部列表透明重置且无广谱 div 透明选择器
    assert.match(css, /\.notifications-toasts \.notification-toast \.notifications-list-container/);
    assert.doesNotMatch(css, /\.notifications-toasts \.notification-toast div \{/);

    // 命令面板应具备 max-height 视口高度约束，且遍历全部顶层规则块确认无 overflow: hidden 裁切
    const quickInputBodies = extractTopLevelRuleBodies(stripped, 'div.quick-input-widget');
    assert.ok(quickInputBodies.length > 0, '应包含 div.quick-input-widget 顶层规则块');
    assert.ok(
      quickInputBodies.some((body) => /max-height:\s*calc\(/.test(body)),
      'div.quick-input-widget 应具备 max-height: calc(...) 视口高度约束',
    );
    for (const body of quickInputBodies) {
      assert.doesNotMatch(body, /overflow:\s*hidden/);
    }

    // 标题栏模块严禁覆写 -webkit-app-region 拖拽语义或窗口控制按钮热区，且本体全部顶层块不得建立包含块或施加 overflow: hidden / z-index
    assert.doesNotMatch(css, /-webkit-app-region\s*:/);
    assert.doesNotMatch(css, /\.window-controls-container\b/);

    const titleBarBodies = extractTopLevelRuleBodies(stripped, '.part.titlebar');
    assert.ok(titleBarBodies.length > 0, '应包含 .part.titlebar 顶层规则块');
    for (const body of titleBarBodies) {
      assert.doesNotMatch(body, /backdrop-filter/);
      assert.doesNotMatch(body, /\b(?:transform|filter|contain|isolation)\s*:/);
      assert.doesNotMatch(body, /overflow:\s*hidden/);
      assert.doesNotMatch(body, /\bz-index\s*:/);
    }

    // 标题栏菜单按钮悬停态严禁施加 transform 等包含块建立属性
    assert.doesNotMatch(css, /\.part\.titlebar \.menubar-menu-button:hover\b/);

    // 二级/三级子菜单容器本体全部顶层规则块不得直接声明 backdrop-filter、background-color 或建立包含块属性
    const submenuBodies = extractTopLevelRuleBodies(stripped, '.action-item .monaco-submenu');
    assert.ok(submenuBodies.length > 0, '应包含 .action-item .monaco-submenu 顶层规则块');
    for (const body of submenuBodies) {
      assert.doesNotMatch(body, /backdrop-filter/);
      assert.doesNotMatch(body, /background-color/);
      assert.doesNotMatch(body, /\b(?:transform|filter|contain|isolation)\s*:/);
    }

    // 代码操作浮层全部顶层规则块不得施加 overflow: hidden 裁切子项
    const actionWidgetBodies = extractTopLevelRuleBodies(stripped, '.action-widget');
    assert.ok(actionWidgetBodies.length > 0, '应包含 .action-widget 顶层规则块');
    for (const body of actionWidgetBodies) {
      assert.doesNotMatch(body, /overflow:\s*hidden/);
    }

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

    // 标签页激活态 .tab.active 全部规则块不得声明 animation（激活脉冲归属 .tab.active .tab-label）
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

    // 调试浮动工具栏本体全部顶层规则块严禁施加 overflow: hidden、backdrop-filter 或包含块建立/定位覆写属性，入场动画仅使用纯透明度且无 forwards
    const debugToolbarBodies = extractTopLevelRuleBodies(stripped, '.debug-toolbar');
    assert.ok(debugToolbarBodies.length > 0, '应包含 .debug-toolbar 顶层规则块');
    for (const body of debugToolbarBodies) {
      assert.doesNotMatch(body, /overflow:\s*hidden/);
      assert.doesNotMatch(body, /backdrop-filter/);
      assert.doesNotMatch(body, /\b(?:transform|filter|contain|isolation|left|top)\s*:/);
    }
    assert.match(css, /\.debug-toolbar::before \{/);
    const debugToolbarAnimBody = debugToolbarBodies.find((body) => /\banimation\s*:/.test(body));
    assert.ok(debugToolbarAnimBody, '应包含 .debug-toolbar 入场动画规则');
    assert.match(debugToolbarAnimBody, /\bteririFadeIn\b/);
    assert.doesNotMatch(debugToolbarAnimBody, /\bforwards\b/);

    // 主侧边栏整栏容器本体全部顶层规则块严禁施加 backdrop-filter（仅标题栏施加柔化毛玻璃）
    const sidebarHostBodies = extractTopLevelRuleBodies(stripped, '.part.sidebar');
    assert.ok(sidebarHostBodies.length > 0, '应包含 .part.sidebar 顶层规则块');
    for (const body of sidebarHostBodies) {
      assert.doesNotMatch(body, /backdrop-filter/);
    }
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

    // 3. 无障碍降级规则与 scrollbar 14 项排除清单、PR #25 新增 5 项动效浮层选择器及全模块动效选择器完全同步
    assert.equal(LIST_ROW_EXCLUDED_SELECTORS.length, 14);
    const reducedCss = buildReducedMotionRule(richConfig);
    assert.doesNotMatch(reducedCss, /^\s*\.monaco-list-row,\s*$/m);
    for (const excluded of LIST_ROW_EXCLUDED_SELECTORS) {
      assert.ok(
        reducedCss.includes(excluded),
        `reducedMotion 应包含排除选择器 ${excluded}`,
      );
    }
    const pr25AnimatedOverlaySelectors = [
      '.simple-find-part',
      '.monaco-editor .parameter-hints-widget',
      '.monaco-editor .rename-box',
      '.debug-toolbar',
      '.monaco-editor .inline-chat-widget',
      '.monaco-editor .zone-widget .inline-chat:not(:has(.inline-chat-widget))',
    ];
    for (const overlaySelector of pr25AnimatedOverlaySelectors) {
      assert.ok(
        reducedCss.includes(overlaySelector),
        `reducedMotion 应同步覆盖新增动效浮层选择器 ${overlaySelector}`,
      );
    }
    assertReducedMotionSync(
      assertCssStructureBalanced(richCss, '窗口过渡+彩虹光标+无障碍同步'),
      '窗口过渡+彩虹光标',
    );
  });
});
