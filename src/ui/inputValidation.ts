import { sanitizeCssColor } from '../styles/sanitizer';

const CSS_COLOR_SENTINEL = '__TERIRI_INVALID_COLOR__';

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
