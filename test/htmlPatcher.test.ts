import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { INJECTION_MARKERS } from '../src/constants';
import {
  injectCssIntoHtml,
  isHtmlPatched,
  removeCssFromHtml,
  sanitizeCssForInlineStyle,
} from '../src/injector/htmlPatcher';

const SAMPLE_HTML = [
  '<!DOCTYPE html>',
  '<html>',
  '<head>',
  '  <meta charset="utf-8" />',
  '  <title>VS Code</title>',
  '</head>',
  '<body>',
  '  <div class="monaco-workbench"></div>',
  '</body>',
  '</html>',
].join('\n');

describe('HTML 幂等注入与清理器（injector/htmlPatcher）', () => {
  it('首次注入应插入到 </head> 之前并包含起止标记', () => {
    assert.equal(isHtmlPatched(SAMPLE_HTML), false);
    const { html, wasAlreadyPatched } = injectCssIntoHtml(
      SAMPLE_HTML,
      'body { color: red; }',
    );
    assert.equal(wasAlreadyPatched, false);
    assert.equal(isHtmlPatched(html), true);
    assert.ok(html.indexOf(INJECTION_MARKERS.start) < html.indexOf('</head>'));
    assert.ok(html.includes(`<style id="${INJECTION_MARKERS.styleTagId}">`));
    assert.ok(html.includes('body { color: red; }'));
  });

  it('重复注入应幂等替换原区块，不产生重复标记', () => {
    const first = injectCssIntoHtml(SAMPLE_HTML, '.v1 { opacity: 0.1; }');
    const second = injectCssIntoHtml(first.html, '.v2 { opacity: 0.9; }');

    assert.equal(second.wasAlreadyPatched, true);
    assert.ok(!second.html.includes('.v1'));
    assert.ok(second.html.includes('.v2 { opacity: 0.9; }'));

    const startCount = second.html.split(INJECTION_MARKERS.start).length - 1;
    const endCount = second.html.split(INJECTION_MARKERS.end).length - 1;
    assert.equal(startCount, 1);
    assert.equal(endCount, 1);
  });

  it('移除注入区块后应与原始 HTML 字节级一致', () => {
    const injected = injectCssIntoHtml(SAMPLE_HTML, '.a { color: blue; }');
    const removed = removeCssFromHtml(injected.html);

    assert.equal(removed.removed, true);
    assert.equal(isHtmlPatched(removed.html), false);
    assert.equal(removed.html, SAMPLE_HTML);
  });

  it('应保留 CRLF 换行风格并在二次幂等替换后不混入 LF 且可完整复原', () => {
    const crlfHtml = SAMPLE_HTML.replace(/\n/g, '\r\n');
    const first = injectCssIntoHtml(crlfHtml, '.crlf-v1 {\n  color: green;\n}');
    assert.equal(first.wasAlreadyPatched, false);
    assert.ok(first.html.includes('\r\n'));
    assert.doesNotMatch(first.html, /(?<!\r)\n/);

    // 二次幂等替换（wasAlreadyPatched === true）同样应保持纯 CRLF，不混入任何孤立 LF
    const second = injectCssIntoHtml(
      first.html,
      '.crlf-v2 {\n  color: purple;\n  opacity: 0.8;\n}',
    );
    assert.equal(second.wasAlreadyPatched, true);
    assert.ok(!second.html.includes('.crlf-v1'));
    assert.ok(second.html.includes('.crlf-v2'));
    assert.doesNotMatch(second.html, /(?<!\r)\n/);

    const removed = removeCssFromHtml(second.html);
    assert.equal(removed.html, crlfHtml);
  });

  it('应对自定义 CSS 中的 </style> 进行转义，防止闭合标签破坏文档', () => {
    const malicious = 'body { content: "</style><script>alert(1)</script>"; }';
    const sanitized = sanitizeCssForInlineStyle(malicious);
    assert.doesNotMatch(sanitized, /<\/style/i);
    assert.match(sanitized, /<\\\/style/);

    const injected = injectCssIntoHtml(SAMPLE_HTML, malicious);
    // 整个文档只能出现一次真实的 </style>
    assert.equal(injected.html.split('</style>').length - 1, 1);
  });

  it('应对自定义 CSS 中内嵌的起止注入标记执行安全中性化，避免二次注入与还原提前截断', () => {
    const cssWithMarkers = [
      `/* ${INJECTION_MARKERS.start} */`,
      `.trick { content: "${INJECTION_MARKERS.end}"; }`,
      `/* ${INJECTION_MARKERS.end} */`,
      '.after-marker { opacity: 0.85; }',
    ].join('\n');

    const sanitized = sanitizeCssForInlineStyle(cssWithMarkers);
    assert.equal(sanitized.includes(INJECTION_MARKERS.start), false);
    assert.equal(sanitized.includes(INJECTION_MARKERS.end), false);

    // 1. 首次注入：文档中仅包含外层 1 对真实起止标记与 1 个 </style>
    const first = injectCssIntoHtml(SAMPLE_HTML, cssWithMarkers);
    assert.equal(first.wasAlreadyPatched, false);
    assert.equal(first.html.split(INJECTION_MARKERS.start).length - 1, 1);
    assert.equal(first.html.split(INJECTION_MARKERS.end).length - 1, 1);
    assert.equal(first.html.split('</style>').length - 1, 1);

    // 2. 二次幂等更新：不得残留旧片段或孤立 </style>
    const second = injectCssIntoHtml(first.html, '.clean-v2 { color: cyan; }');
    assert.equal(second.wasAlreadyPatched, true);
    assert.equal(second.html.includes('.after-marker'), false);
    assert.equal(second.html.split('</style>').length - 1, 1);
    assert.equal(second.html.split(INJECTION_MARKERS.start).length - 1, 1);
    assert.equal(second.html.split(INJECTION_MARKERS.end).length - 1, 1);

    // 3. 还原后与原始 HTML 字节级完全一致
    const removed = removeCssFromHtml(first.html);
    assert.equal(removed.removed, true);
    assert.equal(removed.html, SAMPLE_HTML);
  });

  it('当 HTML 缺少 </head> 时应回退插入到 </html> 之前或文件末尾', () => {
    const noHead = '<html><body>ok</body></html>';
    const res1 = injectCssIntoHtml(noHead, '.x {}');
    assert.ok(res1.html.indexOf(INJECTION_MARKERS.start) < res1.html.indexOf('</html>'));

    const bare = '<div>minimal</div>';
    const res2 = injectCssIntoHtml(bare, '.y {}');
    assert.equal(isHtmlPatched(res2.html), true);
  });

  it('应对单一标记、起止标记倒序与畸形标记进行严格顺序校验', () => {
    const onlyStart = `<html><head>${INJECTION_MARKERS.start}</head></html>`;
    const onlyEnd = `<html><head>${INJECTION_MARKERS.end}</head></html>`;
    const reversed = [
      '<html>',
      '<head>',
      INJECTION_MARKERS.end,
      '<title>VS Code</title>',
      INJECTION_MARKERS.start,
      '</head>',
      '</html>',
    ].join('\n');

    assert.equal(isHtmlPatched(onlyStart), false);
    assert.equal(isHtmlPatched(onlyEnd), false);
    assert.equal(isHtmlPatched(reversed), false);

    // 倒序或畸形标记不应触发错误移除
    assert.deepEqual(removeCssFromHtml(reversed), { html: reversed, removed: false });

    // 倒序标记不应被误判为已注入，再次注入时应按未注入路径在 </head> 前插入完整区块
    const injectedAfterReversed = injectCssIntoHtml(reversed, '.safe { opacity: 1; }');
    assert.equal(injectedAfterReversed.wasAlreadyPatched, false);
    assert.equal(isHtmlPatched(injectedAfterReversed.html), true);
    assert.ok(injectedAfterReversed.html.includes('.safe { opacity: 1; }'));

    // 倒序残留的 END 之后存在合法 START...END 配对时，应准确识别并移除有效区块
    const reversedThenValid = [
      '<html>',
      '<head>',
      INJECTION_MARKERS.end,
      INJECTION_MARKERS.start,
      '<style id="teriri-custom-style">.valid { color: cyan; }</style>',
      INJECTION_MARKERS.end,
      '</head>',
      '</html>',
    ].join('\n');
    assert.equal(isHtmlPatched(reversedThenValid), true);
    const cleaned = removeCssFromHtml(reversedThenValid);
    assert.equal(cleaned.removed, true);
    assert.ok(!cleaned.html.includes('.valid { color: cyan; }'));
    assert.equal(isHtmlPatched(cleaned.html), false);
  });
});
