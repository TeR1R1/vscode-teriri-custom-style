import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

interface LintModule {
  lintTypeScriptSource: (sourceCode: string, relPath: string) => string[];
}

/**
 * 动态加载 ESM 格式的 scripts/lint.mjs 模块（兼容 CommonJS 编译目标）。
 */
async function loadLintModule(): Promise<LintModule> {
  const scriptPath = path.resolve(process.cwd(), 'scripts/lint.mjs');
  const dynamicImport = new Function(
    'specifier',
    'return import(specifier);',
  ) as (specifier: string) => Promise<LintModule>;
  return dynamicImport(pathToFileURL(scriptPath).href);
}

describe('基于 TypeScript AST 的静态检查规则（scripts/lint.mjs）', () => {
  it('字符串字面量、模板纯文本、单行与多行注释及普通标识符中出现敏感词时不应误报', async () => {
    const { lintTypeScriptSource } = await loadLintModule();
    const safeCode = [
      '// debugger; const x: any = 1; console.log("ok");',
      '/* 多行注释中的 as any / Record<string, any> / debugger / console.log() */',
      'const single = "debugger as any console.log(1)";',
      "const double = 'type T = Record<string, any>; debugger; console.log(2)';",
      'const template = `模板纯文本中的 debugger、: any 与 console.log(3)`;',
      'const anyValue = 42;',
      'const company = { debugger: "allowed-property", log: () => {} };',
      'company.log();',
      'export { single, double, template, anyValue, company };',
    ].join('\n');

    const errors = lintTypeScriptSource(safeCode, 'src/safeSample.ts');
    assert.deepEqual(errors, []);
  });

  it('模板字符串 ${...} 插值中的 debugger、any 与 console.log 应被稳定检出', async () => {
    const { lintTypeScriptSource } = await loadLintModule();
    const code = [
      'export function render(value: unknown): string {',
      '  const text = `${(value as any).toString()} ${(() => { debugger; console.log(value); return ""; })()}`;',
      '  return text;',
      '}',
    ].join('\n');

    const errors = lintTypeScriptSource(code, 'src/templateInterpolation.ts');
    assert.equal(errors.length, 3);
    assert.ok(errors.some((e) => e.includes('src/templateInterpolation.ts:2') && e.includes('any')));
    assert.ok(errors.some((e) => e.includes('src/templateInterpolation.ts:2') && e.includes('debugger')));
    assert.ok(errors.some((e) => e.includes('src/templateInterpolation.ts:2') && e.includes('console.log')));
  });

  it('含引号的正则字面量之后的代码不应被误吞，违规项应输出准确行号', async () => {
    const { lintTypeScriptSource } = await loadLintModule();
    const code = [
      "const singleQuoteRegex = /'/g;",
      'const doubleQuoteRegex = /"/g;',
      'export function run(input: string): string {',
      '  const cleaned = input.replace(singleQuoteRegex, "").replace(doubleQuoteRegex, "");',
      '  debugger;',
      '  const data: Record<string, any> = {};',
      '  console.log(cleaned, data);',
      '  return cleaned;',
      '}',
    ].join('\n');

    const errors = lintTypeScriptSource(code, 'src/regexAfter.ts');
    assert.equal(errors.length, 3);
    assert.ok(errors.some((e) => e.includes('src/regexAfter.ts:5') && e.includes('debugger')));
    assert.ok(errors.some((e) => e.includes('src/regexAfter.ts:6') && e.includes('any')));
    assert.ok(errors.some((e) => e.includes('src/regexAfter.ts:7') && e.includes('console.log')));
  });

  it('应检出各类显式 any（类型标注、断言、Record/Array/Promise 泛型与默认泛型参数）', async () => {
    const { lintTypeScriptSource } = await loadLintModule();
    const code = [
      'export type Dict = Record<string, any>;',
      'export type List = Array<any>;',
      'export type AsyncVal = Promise<any>;',
      'export type GenericDefault<T = any> = { value: T };',
      'export function cast(v: unknown): number {',
      '  const a: any = v;',
      '  return (a as any) + 1;',
      '}',
    ].join('\n');

    const errors = lintTypeScriptSource(code, 'test/anyVariants.test.ts');
    assert.equal(errors.length, 6);
    assert.ok(errors.some((e) => e.includes(':1 ')));
    assert.ok(errors.some((e) => e.includes(':2 ')));
    assert.ok(errors.some((e) => e.includes(':3 ')));
    assert.ok(errors.some((e) => e.includes(':4 ')));
    assert.ok(errors.some((e) => e.includes(':6 ')));
    assert.ok(errors.some((e) => e.includes(':7 ')));
  });

  it('console.log 检查应仅拦截非 src/uninstall.ts 的运行时代码（含可选链与下标访问）', async () => {
    const { lintTypeScriptSource } = await loadLintModule();
    const code = [
      'console.log("direct");',
      'console?.log("optional");',
      'console["log"]("bracket");',
      'console[`log`]("template");',
      '(console.log)("wrapped");',
    ].join('\n');

    const runtimeErrors = lintTypeScriptSource(code, 'src/runtime.ts');
    assert.equal(runtimeErrors.length, 5);

    const uninstallErrors = lintTypeScriptSource(code, 'src/uninstall.ts');
    assert.deepEqual(uninstallErrors, []);

    const testErrors = lintTypeScriptSource(code, 'test/sample.test.ts');
    assert.deepEqual(testErrors, []);
  });
});
