/**
 * CSS 插值配置安全清洗工具：
 * 过滤可能破坏 <style> 块结构或注入非法规则的字符（如 `{`、`}`、`;`、`</style`、`/*`、换行等），
 * 补齐单双引号与括号配对平衡校验，并在检测到非法内容时安全回退到默认值。
 */

const DANGEROUS_CSS_PATTERN = /[{};\\]|<\/style|\/\*|\*\/|[\r\n]/i;
const DANGEROUS_VALUE_PATTERN =
  /[{};<>\\]|<\/style|\/\*|\*\/|[\r\n]|url\s*\(|expression\s*\(/i;

const SAFE_HEX_COLOR_PATTERN =
  /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const SAFE_COLOR_FUNCTION_PREFIX =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color|var)\(/i;

/** CSS Color 4 标准命名色（148 个）及 transparent / currentcolor 关键字 */
const STANDARD_CSS_NAMED_COLORS: ReadonlySet<string> = new Set([
  'aliceblue',
  'antiquewhite',
  'aqua',
  'aquamarine',
  'azure',
  'beige',
  'bisque',
  'black',
  'blanchedalmond',
  'blue',
  'blueviolet',
  'brown',
  'burlywood',
  'cadetblue',
  'chartreuse',
  'chocolate',
  'coral',
  'cornflowerblue',
  'cornsilk',
  'crimson',
  'currentcolor',
  'cyan',
  'darkblue',
  'darkcyan',
  'darkgoldenrod',
  'darkgray',
  'darkgreen',
  'darkgrey',
  'darkkhaki',
  'darkmagenta',
  'darkolivegreen',
  'darkorange',
  'darkorchid',
  'darkred',
  'darksalmon',
  'darkseagreen',
  'darkslateblue',
  'darkslategray',
  'darkslategrey',
  'darkturquoise',
  'darkviolet',
  'deeppink',
  'deepskyblue',
  'dimgray',
  'dimgrey',
  'dodgerblue',
  'firebrick',
  'floralwhite',
  'forestgreen',
  'fuchsia',
  'gainsboro',
  'ghostwhite',
  'gold',
  'goldenrod',
  'gray',
  'green',
  'greenyellow',
  'grey',
  'honeydew',
  'hotpink',
  'indianred',
  'indigo',
  'ivory',
  'khaki',
  'lavender',
  'lavenderblush',
  'lawngreen',
  'lemonchiffon',
  'lightblue',
  'lightcoral',
  'lightcyan',
  'lightgoldenrodyellow',
  'lightgray',
  'lightgreen',
  'lightgrey',
  'lightpink',
  'lightsalmon',
  'lightseagreen',
  'lightskyblue',
  'lightslategray',
  'lightslategrey',
  'lightsteelblue',
  'lightyellow',
  'lime',
  'limegreen',
  'linen',
  'magenta',
  'maroon',
  'mediumaquamarine',
  'mediumblue',
  'mediumorchid',
  'mediumpurple',
  'mediumseagreen',
  'mediumslateblue',
  'mediumspringgreen',
  'mediumturquoise',
  'mediumvioletred',
  'midnightblue',
  'mintcream',
  'mistyrose',
  'moccasin',
  'navajowhite',
  'navy',
  'oldlace',
  'olive',
  'olivedrab',
  'orange',
  'orangered',
  'orchid',
  'palegoldenrod',
  'palegreen',
  'paleturquoise',
  'palevioletred',
  'papayawhip',
  'peachpuff',
  'peru',
  'pink',
  'plum',
  'powderblue',
  'purple',
  'rebeccapurple',
  'red',
  'rosybrown',
  'royalblue',
  'saddlebrown',
  'salmon',
  'sandybrown',
  'seagreen',
  'seashell',
  'sienna',
  'silver',
  'skyblue',
  'slateblue',
  'slategray',
  'slategrey',
  'snow',
  'springgreen',
  'steelblue',
  'tan',
  'teal',
  'thistle',
  'tomato',
  'transparent',
  'turquoise',
  'violet',
  'wheat',
  'white',
  'whitesmoke',
  'yellow',
  'yellowgreen',
]);

/**
 * 校验字符串中的单双引号、圆括号与方括号是否严格成对闭合且不出现负嵌套深度。
 * 引号内部的括号字符不计入嵌套深度（如属性选择器 `span[data-label="a(b)"]`）。
 */
function hasBalancedDelimiters(value: string): boolean {
  let quoteChar: "'" | '"' | null = null;
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quoteChar) {
      if (ch === quoteChar) {
        quoteChar = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quoteChar = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth < 0) {
        return false;
      }
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
      if (bracketDepth < 0) {
        return false;
      }
    }
  }

  return quoteChar === null && parenDepth === 0 && bracketDepth === 0;
}

/**
 * 按顶层逗号拆分 CSS 选择器列表，忽略单双引号、圆括号与方括号内部的逗号。
 */
function splitTopLevelSelectorList(value: string): string[] {
  const segments: string[] = [];
  let quoteChar: "'" | '"' | null = null;
  let parenDepth = 0;
  let bracketDepth = 0;
  let segmentStart = 0;

  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quoteChar) {
      if (ch === quoteChar) {
        quoteChar = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quoteChar = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      segments.push(value.slice(segmentStart, i));
      segmentStart = i + 1;
    }
  }

  segments.push(value.slice(segmentStart));
  return segments;
}

/**
 * 剥离单双引号内部文本，用于检测未加引号的非法关键字（如 !important）。
 */
function stripQuotedStrings(value: string): string {
  let quoteChar: "'" | '"' | null = null;
  let result = '';

  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quoteChar) {
      if (ch === quoteChar) {
        quoteChar = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quoteChar = ch;
      continue;
    }

    result += ch;
  }

  return result;
}

/**
 * 校验 CSS 颜色函数是否为单一完整的外层函数调用（允许嵌套如 `color-mix(..., var(...))`），
 * 拒绝提前闭合、方括号失配或尾随多余内容（如 `rgb(1, 2, 3) extra()`、`var(--x, [unclosed)`）。
 */
function isValidColorFunction(value: string): boolean {
  if (!hasBalancedDelimiters(value)) {
    return false;
  }

  const prefixMatch = SAFE_COLOR_FUNCTION_PREFIX.exec(value);
  if (!prefixMatch || !value.endsWith(')')) {
    return false;
  }

  const openParenIndex = prefixMatch[0].length - 1;
  const innerArgs = value.slice(openParenIndex + 1, -1).trim();
  if (!innerArgs) {
    return false;
  }

  let quoteChar: "'" | '"' | null = null;
  let parenDepth = 0;

  for (let i = openParenIndex; i < value.length; i += 1) {
    const ch = value[i];
    if (quoteChar) {
      if (ch === quoteChar) {
        quoteChar = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quoteChar = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth < 0) {
        return false;
      }
      // 外层函数必须在最后一个字符处闭合，防止 `rgb(0,0,0) red` 绕过
      if (parenDepth === 0 && i !== value.length - 1) {
        return false;
      }
    }
  }

  return quoteChar === null && parenDepth === 0;
}

/**
 * 清洗 CSS 选择器（例如 keywordHighlightSelector）。
 * 空字符串表示用户主动禁用，直接返回空字符串；
 * 含危险字符、定界符未配平、空选择器段、首尾悬空组合符或 !important 时回退到安全默认值。
 */
export function sanitizeCssSelector(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (
    DANGEROUS_CSS_PATTERN.test(trimmed) ||
    /[@<]/.test(trimmed) ||
    !hasBalancedDelimiters(trimmed)
  ) {
    return fallback;
  }

  const segments = splitTopLevelSelectorList(trimmed);
  for (const segment of segments) {
    const part = segment.trim();
    if (!part) {
      return fallback;
    }
    if (/^[>+~]|[>+~]$/.test(part)) {
      return fallback;
    }
    if (/!\s*important\b/i.test(stripQuotedStrings(part))) {
      return fallback;
    }
  }

  return trimmed;
}

/**
 * 清洗字体族配置（uiFontFamily / hoverFontFamily）。
 * 空字符串表示继承默认字体；非法内容或引号/括号未闭合时回退到安全默认值。
 */
export function sanitizeFontFamily(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (
    DANGEROUS_VALUE_PATTERN.test(trimmed) ||
    /@/.test(trimmed) ||
    !hasBalancedDelimiters(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

/**
 * 清洗 CSS 颜色值（cursor.color）。
 * 仅允许合法的十六进制、标准 CSS Color 4 命名色或单一完整的 CSS 颜色函数（含 `color()` / `color-mix()` / `var()`），
 * 非法内容或括号/引号未闭合时回退到安全默认值。
 */
export function sanitizeCssColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return fallback;
  }
  if (DANGEROUS_VALUE_PATTERN.test(trimmed) || /@/.test(trimmed)) {
    return fallback;
  }
  if (
    SAFE_HEX_COLOR_PATTERN.test(trimmed) ||
    STANDARD_CSS_NAMED_COLORS.has(trimmed.toLowerCase()) ||
    isValidColorFunction(trimmed)
  ) {
    return trimmed;
  }
  return fallback;
}
