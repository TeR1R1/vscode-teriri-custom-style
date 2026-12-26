/**
 * CSS 插值配置安全清洗工具：
 * 过滤可能破坏 <style> 块结构或注入非法规则的字符（如 `{`、`}`、`;`、`</style`、`/*`、换行等），
 * 在检测到非法内容时安全回退到默认值。
 */

const DANGEROUS_CSS_PATTERN = /[{};\\]|<\/style|\/\*|\*\/|[\r\n]/i;
const DANGEROUS_VALUE_PATTERN = /[{};<>\\]|<\/style|\/\*|\*\/|[\r\n]|url\s*\(|expression\s*\(/i;

const SAFE_HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SAFE_NAMED_COLOR_PATTERN = /^[a-zA-Z]{2,32}$/;
const SAFE_FUNC_COLOR_PATTERN =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|var)\([^;{}<>\\]+\)$/i;

/**
 * 清洗 CSS 选择器（例如 keywordHighlightSelector）。
 * 空字符串表示用户主动禁用，直接返回空字符串；非法内容回退到安全默认值。
 */
export function sanitizeCssSelector(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (DANGEROUS_CSS_PATTERN.test(trimmed) || /[@<]/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

/**
 * 清洗字体族配置（uiFontFamily / hoverFontFamily）。
 * 空字符串表示继承默认字体；非法内容回退到安全默认值。
 */
export function sanitizeFontFamily(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (DANGEROUS_VALUE_PATTERN.test(trimmed) || /@/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

/**
 * 清洗 CSS 颜色值（cursor.color）。
 * 仅允许合法的十六进制、命名色或常见 CSS 颜色函数，非法内容回退到安全默认值。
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
    SAFE_NAMED_COLOR_PATTERN.test(trimmed) ||
    SAFE_FUNC_COLOR_PATTERN.test(trimmed)
  ) {
    return trimmed;
  }
  return fallback;
}
