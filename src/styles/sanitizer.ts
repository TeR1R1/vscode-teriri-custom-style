/**
 * CSS 插值配置安全清洗工具：
 * 过滤可能破坏 <style> 块结构或注入非法规则的字符（如 `{`、`}`、`;`、`</style`、`/*`、换行等），
 * 补齐单双引号与括号配对平衡校验，并在检测到非法内容时安全回退到默认值。
 */

const DANGEROUS_CSS_PATTERN = /[{};\\]|<\/style|\/\*|\*\/|[\u0000-\u001f\u007f]/i;
const DANGEROUS_VALUE_PATTERN =
  /[{};<>\\]|<\/style|\/\*|\*\/|[\u0000-\u001f\u007f]|url\s*\(|expression\s*\(/i;

const SAFE_HEX_COLOR_PATTERN =
  /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const SAFE_COLOR_FUNCTION_PREFIX =
  /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color|var)\(/i;

const CUSTOM_PROPERTY_NAME_PATTERN = /^--[a-zA-Z0-9_-]+$/;
const CSS_CHANNEL_TOKEN_PATTERN =
  /^(?:none|[+-]?(?:\d+\.?\d*|\.\d+)(?:%|deg|rad|grad|turn)?)$/i;
const CSS_PERCENT_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)%$/;
const COLOR_MIX_METHOD_PATTERN =
  /^in\s+(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|lab|oklab|xyz|xyz-d50|xyz-d65|hsl|hwb|lch|oklch)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?$/i;
const PREDEFINED_COLOR_SPACES: ReadonlySet<string> = new Set([
  'srgb',
  'srgb-linear',
  'display-p3',
  'a98-rgb',
  'prophoto-rgb',
  'rec2020',
  'xyz',
  'xyz-d50',
  'xyz-d65',
]);
const LEGACY_PSEUDO_ELEMENT_PATTERN =
  /(?:^|[^:]):(?:before|after|first-line|first-letter)\b/i;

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
 * 按顶层分隔符（逗号或斜杠）拆分表达式，忽略单双引号、圆括号与方括号内部内容。
 */
function splitTopLevelByChar(value: string, delimiter: ',' | '/'): string[] {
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
    } else if (ch === delimiter && parenDepth === 0 && bracketDepth === 0) {
      segments.push(value.slice(segmentStart, i));
      segmentStart = i + 1;
    }
  }

  segments.push(value.slice(segmentStart));
  return segments;
}

/**
 * 查找首个顶层逗号位置，用于拆分 var(--ident, fallback) 的自定义属性名与回退值。
 */
function findFirstTopLevelComma(value: string): number {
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
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      return i;
    }
  }

  return -1;
}

/**
 * 按顶层空白拆分参数列表，保留括号函数整体为一个词元（如 `var(--x) 50%`）。
 */
function splitTopLevelWhitespace(value: string): string[] {
  const tokens: string[] = [];
  let quoteChar: "'" | '"' | null = null;
  let parenDepth = 0;
  let bracketDepth = 0;
  let tokenStart = -1;

  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quoteChar) {
      if (ch === quoteChar) {
        quoteChar = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      if (tokenStart === -1) {
        tokenStart = i;
      }
      quoteChar = ch;
    } else if (ch === '(') {
      if (tokenStart === -1) {
        tokenStart = i;
      }
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
    } else if (ch === '[') {
      if (tokenStart === -1) {
        tokenStart = i;
      }
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
    } else if (/\s/.test(ch) && parenDepth === 0 && bracketDepth === 0) {
      if (tokenStart !== -1) {
        tokens.push(value.slice(tokenStart, i));
        tokenStart = -1;
      }
    } else if (tokenStart === -1) {
      tokenStart = i;
    }
  }

  if (tokenStart !== -1) {
    tokens.push(value.slice(tokenStart));
  }

  return tokens;
}

/**
 * 剥离单双引号内部文本，用于检测未加引号的非法关键字（如 !important）或伪元素。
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
 * 校验颜色通道或透明度参数是否为合法数字/百分比/角度/none 或简单自定义属性引用。
 */
function isValidColorChannelToken(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) {
    return false;
  }
  if (CSS_CHANNEL_TOKEN_PATTERN.test(trimmed)) {
    return true;
  }
  const varMatch = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*\)$/i.exec(trimmed);
  return varMatch !== null;
}

/**
 * 校验现代空格/斜杠语法的 3 通道 + 可选 alpha 参数（如 `0 229 255 / 0.8`）。
 */
function isValidModernColorChannels(innerArgs: string): boolean {
  if (findFirstTopLevelComma(innerArgs) !== -1) {
    return false;
  }
  const slashParts = splitTopLevelByChar(innerArgs, '/');
  if (slashParts.length > 2) {
    return false;
  }
  const channelTokens = splitTopLevelWhitespace(slashParts[0].trim());
  if (
    channelTokens.length !== 3 ||
    !channelTokens.every(isValidColorChannelToken)
  ) {
    return false;
  }
  if (slashParts.length === 2) {
    const alphaTokens = splitTopLevelWhitespace(slashParts[1].trim());
    if (alphaTokens.length !== 1 || !isValidColorChannelToken(alphaTokens[0])) {
      return false;
    }
  }
  return true;
}

/**
 * 校验单个独立 CSS 颜色值（十六进制、标准命名色或合法颜色函数），用于顶层入口与 var()/color-mix() 递归校验。
 */
function isValidSingleCssColor(value: string, depth = 0): boolean {
  if (depth > 8) {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (DANGEROUS_VALUE_PATTERN.test(trimmed) || /@/.test(trimmed)) {
    return false;
  }
  return (
    SAFE_HEX_COLOR_PATTERN.test(trimmed) ||
    STANDARD_CSS_NAMED_COLORS.has(trimmed.toLowerCase()) ||
    isValidColorFunction(trimmed, depth)
  );
}

/**
 * 校验 CSS 颜色函数是否为单一完整且参数合法的外层函数调用（允许嵌套如 `color-mix(..., var(...))`），
 * 拒绝非法参数（如 `var(foo)`、`rgb(not-a-color)`）、多阴影参数注入、方括号失配或尾随多余内容。
 */
function isValidColorFunction(value: string, depth = 0): boolean {
  if (depth > 8 || !hasBalancedDelimiters(value) || /[[\]]/.test(value)) {
    return false;
  }

  const prefixMatch = SAFE_COLOR_FUNCTION_PREFIX.exec(value);
  if (!prefixMatch || !value.endsWith(')')) {
    return false;
  }

  const fnName = prefixMatch[1].toLowerCase();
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

  if (quoteChar !== null || parenDepth !== 0) {
    return false;
  }

  if (fnName === 'var') {
    const commaIdx = findFirstTopLevelComma(innerArgs);
    if (commaIdx === -1) {
      return CUSTOM_PROPERTY_NAME_PATTERN.test(innerArgs);
    }
    const propName = innerArgs.slice(0, commaIdx).trim();
    const fallbackExpr = innerArgs.slice(commaIdx + 1).trim();
    return (
      CUSTOM_PROPERTY_NAME_PATTERN.test(propName) &&
      isValidSingleCssColor(fallbackExpr, depth + 1)
    );
  }

  if (fnName === 'color-mix') {
    const args = splitTopLevelByChar(innerArgs, ',');
    if (args.length !== 3 || !COLOR_MIX_METHOD_PATTERN.test(args[0].trim())) {
      return false;
    }
    for (const colorArg of [args[1].trim(), args[2].trim()]) {
      const tokens = splitTopLevelWhitespace(colorArg);
      if (tokens.length === 1) {
        if (!isValidSingleCssColor(tokens[0], depth + 1)) {
          return false;
        }
      } else if (tokens.length === 2) {
        const firstIsPct =
          CSS_PERCENT_PATTERN.test(tokens[0]) &&
          isValidSingleCssColor(tokens[1], depth + 1);
        const secondIsPct =
          isValidSingleCssColor(tokens[0], depth + 1) &&
          CSS_PERCENT_PATTERN.test(tokens[1]);
        if (!firstIsPct && !secondIsPct) {
          return false;
        }
      } else {
        return false;
      }
    }
    return true;
  }

  if (fnName === 'color') {
    if (findFirstTopLevelComma(innerArgs) !== -1) {
      return false;
    }
    const slashParts = splitTopLevelByChar(innerArgs, '/');
    if (slashParts.length > 2) {
      return false;
    }
    const leftTokens = splitTopLevelWhitespace(slashParts[0].trim());
    if (
      leftTokens.length !== 4 ||
      !PREDEFINED_COLOR_SPACES.has(leftTokens[0].toLowerCase()) ||
      !leftTokens.slice(1).every(isValidColorChannelToken)
    ) {
      return false;
    }
    if (slashParts.length === 2) {
      const alphaTokens = splitTopLevelWhitespace(slashParts[1].trim());
      if (alphaTokens.length !== 1 || !isValidColorChannelToken(alphaTokens[0])) {
        return false;
      }
    }
    return true;
  }

  if (
    fnName === 'rgb' ||
    fnName === 'rgba' ||
    fnName === 'hsl' ||
    fnName === 'hsla'
  ) {
    const commaParts = splitTopLevelByChar(innerArgs, ',');
    if (commaParts.length > 1) {
      if (
        (commaParts.length !== 3 && commaParts.length !== 4) ||
        splitTopLevelByChar(innerArgs, '/').length > 1
      ) {
        return false;
      }
      return commaParts.every((part) => isValidColorChannelToken(part));
    }
    return isValidModernColorChannels(innerArgs);
  }

  // hwb / lab / lch / oklab / oklch
  return isValidModernColorChannels(innerArgs);
}

/**
 * 清洗 CSS 选择器（例如 keywordHighlightSelector）。
 * 空字符串表示用户主动禁用，直接返回空字符串；
 * 含危险字符、控制字符、定界符未配平、空选择器段、首尾悬空组合符、伪元素或 !important 时回退到安全默认值。
 */
export function sanitizeCssSelector(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (
    DANGEROUS_CSS_PATTERN.test(value) ||
    /[@<]/.test(trimmed) ||
    !hasBalancedDelimiters(trimmed)
  ) {
    return fallback;
  }

  const segments = splitTopLevelByChar(trimmed, ',');
  for (const segment of segments) {
    const part = segment.trim();
    if (!part) {
      return fallback;
    }
    if (/^[>+~]|[>+~]$/.test(part)) {
      return fallback;
    }
    const strippedPart = stripQuotedStrings(part);
    if (
      /!\s*important\b/i.test(strippedPart) ||
      /::/.test(strippedPart) ||
      LEGACY_PSEUDO_ELEMENT_PATTERN.test(strippedPart)
    ) {
      return fallback;
    }
  }

  return trimmed;
}

/**
 * 清洗字体族配置（uiFontFamily / hoverFontFamily）。
 * 空字符串表示继承默认字体；含控制字符、空段、!important 或引号/括号未闭合时回退到安全默认值。
 */
export function sanitizeFontFamily(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (
    DANGEROUS_VALUE_PATTERN.test(value) ||
    /@/.test(trimmed) ||
    !hasBalancedDelimiters(trimmed) ||
    /!\s*important\b/i.test(stripQuotedStrings(trimmed))
  ) {
    return fallback;
  }
  const segments = splitTopLevelByChar(trimmed, ',');
  if (segments.some((segment) => segment.trim().length === 0)) {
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
  if (!trimmed || DANGEROUS_VALUE_PATTERN.test(value)) {
    return fallback;
  }
  return isValidSingleCssColor(trimmed) ? trimmed : fallback;
}
