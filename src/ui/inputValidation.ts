import {
  sanitizeCssColor,
  sanitizeCssSelector,
  sanitizeFontFamily,
} from '../styles/sanitizer';

const CSS_COLOR_SENTINEL = '__TERIRI_INVALID_COLOR__';
const FONT_FAMILY_SENTINEL = '__TERIRI_INVALID_FONT_FAMILY__';
const CSS_SELECTOR_SENTINEL = '__TERIRI_INVALID_CSS_SELECTOR__';

/**
 * 纯函数数值输入校验器（不依赖 vscode 模块，便于单元测试）：
 * - 先拦截空字符串或纯空白，防止 Number("") === 0 在 min <= 0 时误通过校验并清零配置；
 * - 再校验有限数值与 [min, max] 闭区间范围。
 */
export function validateNumberInput(
  text: string,
  min: number,
  max: number,
): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return `请输入 ${min}–${max} 之间的有效数字`;
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return `请输入 ${min}–${max} 之间的有效数字`;
  }

  return undefined;
}

/**
 * 防卫性解析经过校验的数值输入；若为空白、非有限数值或越界则返回 undefined。
 */
export function parseValidatedNumberInput(
  text: string,
  min: number,
  max: number,
): number | undefined {
  if (validateNumberInput(text, min, max) !== undefined) {
    return undefined;
  }
  return Number(text.trim());
}

/**
 * 纯函数 CSS 颜色输入校验器：
 * - 拦截空字符串或纯空白；
 * - 复用 sanitizeCssColor 校验十六进制、标准命名色及合法 CSS 颜色函数。
 */
export function validateCssColorInput(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return '请输入有效的 CSS 颜色值（例如 #00e5ff、rgb(0, 229, 255) 或 cyan）';
  }
  const sanitized = sanitizeCssColor(trimmed, CSS_COLOR_SENTINEL);
  if (sanitized === CSS_COLOR_SENTINEL) {
    return '颜色格式不受支持或包含非法字符，请输入合法 CSS 颜色（例如 #00e5ff、rgb(0, 229, 255) 或 cyan）';
  }
  return undefined;
}

/**
 * 防卫性解析经过校验的 CSS 颜色输入；若无效则返回 undefined。
 */
export function parseValidatedCssColorInput(text: string): string | undefined {
  if (validateCssColorInput(text) !== undefined) {
    return undefined;
  }
  return text.trim();
}

/**
 * 纯函数字体族输入校验器：
 * - 允许空字符串（表示恢复系统默认或继承 VS Code 原生字体）；
 * - 复用 sanitizeFontFamily 拦截注入字符、控制字符、空段、!important 及引号/括号失配。
 */
export function validateFontFamilyInput(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const sanitized = sanitizeFontFamily(trimmed, FONT_FAMILY_SENTINEL);
  if (sanitized === FONT_FAMILY_SENTINEL) {
    return '字体族格式无效或包含非法字符，请检查引号/括号配对与逗号分隔（留空可恢复默认）';
  }
  return undefined;
}

/**
 * 防卫性解析经过校验的字体族输入；空字符串返回 ""，非法值返回 undefined。
 */
export function parseValidatedFontFamilyInput(
  text: string,
): string | undefined {
  if (validateFontFamilyInput(text) !== undefined) {
    return undefined;
  }
  return text.trim();
}

/**
 * 纯函数 CSS 选择器输入校验器：
 * - 允许空字符串（表示禁用关键字高亮光效）；
 * - 复用 sanitizeCssSelector 拦截注入字符、定界符失配、伪元素、悬空组合符与 !important。
 */
export function validateCssSelectorInput(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const sanitized = sanitizeCssSelector(trimmed, CSS_SELECTOR_SENTINEL);
  if (sanitized === CSS_SELECTOR_SENTINEL) {
    return 'CSS 选择器格式无效或包含受限语法（如伪元素、!important 或未闭合括号），留空可禁用';
  }
  return undefined;
}

/**
 * 防卫性解析经过校验的 CSS 选择器输入；空字符串返回 ""，非法值返回 undefined。
 */
export function parseValidatedCssSelectorInput(
  text: string,
): string | undefined {
  if (validateCssSelectorInput(text) !== undefined) {
    return undefined;
  }
  return text.trim();
}
