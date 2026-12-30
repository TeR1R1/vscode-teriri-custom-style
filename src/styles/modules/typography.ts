import { DEFAULT_CONFIG } from '../../config/defaults';
import { TeririStyleConfig } from '../../types';
import { sanitizeFontFamily } from '../sanitizer';

/** 模块：全局界面字体自定义 */
export function buildTypographyModule(config: TeririStyleConfig): string {
  const safeUiFontFamily = sanitizeFontFamily(
    config.typography.uiFontFamily,
    DEFAULT_CONFIG.typography.uiFontFamily,
  );
  if (!safeUiFontFamily) {
    return '';
  }

  return [
    '/* === 模块：界面字体排版 === */',
    '.monaco-workbench, .monaco-workbench.mac, .monaco-workbench.windows, .monaco-workbench.linux {',
    `  font-family: ${safeUiFontFamily};`,
    '}',
  ].join('\n');
}
