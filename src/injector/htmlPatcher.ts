import { INJECTION_MARKERS } from '../constants';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const MARKER_BLOCK_REGEX = new RegExp(
  `\\r?\\n?${escapeRegExp(INJECTION_MARKERS.start)}[\\s\\S]*?${escapeRegExp(INJECTION_MARKERS.end)}`,
  'g',
);

const EMBEDDED_MARKER_REGEX = new RegExp(
  `${escapeRegExp(INJECTION_MARKERS.start)}|${escapeRegExp(INJECTION_MARKERS.end)}`,
  'g',
);

/**
 * 防止自定义 CSS 中出现 `</style>` 提前闭合 HTML 标签，或内嵌注入起止注释标记导致
 * 二次注入与还原匹配提前截断，将其安全转义中性化（在 CSS 字符串与注释中均保持合法语法）。
 */
export function sanitizeCssForInlineStyle(css: string): string {
  return css
    .replace(/<\/style/gi, '<\\/style')
    .replace(EMBEDDED_MARKER_REGEX, (matched) =>
      matched.replace('<!--', '<\\!--').replace('-->', '--\\>'),
    );
}

/**
 * 构建带有起止注释标记的完整 `<style>` 注入片段。
 */
export function buildInjectedBlock(css: string): string {
  const safeCss = sanitizeCssForInlineStyle(css.trim());
  return [
    INJECTION_MARKERS.start,
    `<style id="${INJECTION_MARKERS.styleTagId}">`,
    safeCss,
    '</style>',
    INJECTION_MARKERS.end,
  ].join('\n');
}

/**
 * 判断 HTML 内容中是否已存在有效的 Teriri Custom Style 起止注入标记
 * （严格要求结束标记位于开始标记之后，避免倒序或畸形标记误判）。
 */
export function isHtmlPatched(html: string): boolean {
  const startIndex = html.indexOf(INJECTION_MARKERS.start);
  if (startIndex < 0) {
    return false;
  }
  const endIndex = html.indexOf(
    INJECTION_MARKERS.end,
    startIndex + INJECTION_MARKERS.start.length,
  );
  return endIndex >= 0;
}

/**
 * 将 CSS 幂等注入或更新到 workbench.html 内容中：
 * - 若已存在起止标记区块，则在原位置替换（幂等更新）；
 * - 若不存在，则优先插入到 `</head>` 之前，其次 `</html>` 之前，最后追加到末尾。
 */
export function injectCssIntoHtml(
  html: string,
  css: string,
): { html: string; wasAlreadyPatched: boolean } {
  const block = buildInjectedBlock(css);
  const wasAlreadyPatched = isHtmlPatched(html);

  // 检测原始文件换行风格以保持最小变更（覆盖首次注入与二次幂等替换两个分支）
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const normalizedBlock =
    eol === '\r\n'
      ? block.replace(/\r?\n/g, '\r\n')
      : block.replace(/\r\n/g, '\n');

  if (wasAlreadyPatched) {
    // 先清理可能存在的重复区块，再在首次出现处替换
    const firstMatchIndex = html.indexOf(INJECTION_MARKERS.start);
    const cleanedBefore = html.slice(0, firstMatchIndex);
    const remainder = html.slice(firstMatchIndex);
    const firstEndIdx = remainder.indexOf(INJECTION_MARKERS.end);
    const afterFirst =
      firstEndIdx >= 0
        ? remainder
            .slice(firstEndIdx + INJECTION_MARKERS.end.length)
            .replace(MARKER_BLOCK_REGEX, '')
        : '';

    return {
      html: `${cleanedBefore}${normalizedBlock}${afterFirst}`,
      wasAlreadyPatched: true,
    };
  }

  const headCloseMatch = /<\/head>/i.exec(html);
  if (headCloseMatch && headCloseMatch.index !== undefined) {
    const idx = headCloseMatch.index;
    return {
      html: `${html.slice(0, idx)}${normalizedBlock}${eol}${html.slice(idx)}`,
      wasAlreadyPatched: false,
    };
  }

  const htmlCloseMatch = /<\/html>/i.exec(html);
  if (htmlCloseMatch && htmlCloseMatch.index !== undefined) {
    const idx = htmlCloseMatch.index;
    return {
      html: `${html.slice(0, idx)}${normalizedBlock}${eol}${html.slice(idx)}`,
      wasAlreadyPatched: false,
    };
  }

  const separator = html.length > 0 && !html.endsWith('\n') ? eol : '';
  return {
    html: `${html}${separator}${normalizedBlock}${eol}`,
    wasAlreadyPatched: false,
  };
}

/**
 * 从 workbench.html 内容中彻底移除 Teriri Custom Style 注入区块。
 */
export function removeCssFromHtml(html: string): {
  html: string;
  removed: boolean;
} {
  if (!isHtmlPatched(html)) {
    return { html, removed: false };
  }

  // 同时移除注入时紧跟在 END 标记后的单个换行符，以便与原始内容字节级一致
  const exactRegex = new RegExp(
    `${escapeRegExp(INJECTION_MARKERS.start)}[\\s\\S]*?${escapeRegExp(INJECTION_MARKERS.end)}\\r?\\n?`,
    'g',
  );
  const cleaned = html.replace(exactRegex, '');
  return {
    html: cleaned,
    removed: cleaned !== html,
  };
}
