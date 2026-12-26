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

  it('当 HTML 缺少 </head> 时应回退插入到 </html> 之前或文件末尾', () => {
    const noHead = '<html><body>ok</body></html>';
    const res1 = injectCssIntoHtml(noHead, '.x {}');
    assert.ok(res1.html.indexOf(INJECTION_MARKERS.start) < res1.html.indexOf('</html>'));

    const bare = '<div>minimal</div>';
    const res2 = injectCssIntoHtml(bare, '.y {}');
    assert.equal(isHtmlPatched(res2.html), true);
  });
});
