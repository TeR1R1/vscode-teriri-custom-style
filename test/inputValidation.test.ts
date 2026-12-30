import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  parseValidatedCssColorInput,
  parseValidatedCssSelectorInput,
  parseValidatedFontFamilyInput,
  parseValidatedNumberInput,
  validateCssColorInput,
  validateCssSelectorInput,
  validateFontFamilyInput,
  validateNumberInput,
} from '../src/ui/inputValidation';

describe('数值输入校验器（ui/inputValidation）', () => {
  it('空字符串与纯空白必须被拦截，防止 min <= 0 时误解析为 0', () => {
    for (const empty of ['', ' ', '   ', '\t\n']) {
      const msg = validateNumberInput(empty, 0, 40);
      assert.ok(typeof msg === 'string' && msg.includes('0–40'));
      assert.equal(parseValidatedNumberInput(empty, 0, 40), undefined);
    }
  });

  it('非数字、NaN、Infinity 与越界数值均应返回错误提示', () => {
    for (const invalid of ['abc', 'NaN', 'Infinity', '-Infinity', '-1', '41', '12px']) {
      const msg = validateNumberInput(invalid, 0, 40);
      assert.ok(typeof msg === 'string' && msg.length > 0);
      assert.equal(parseValidatedNumberInput(invalid, 0, 40), undefined);
    }

    assert.ok(validateNumberInput('0.1', 0.2, 3) !== undefined);
    assert.ok(validateNumberInput('3.5', 0.2, 3) !== undefined);
  });

  it('合法边界值（含显式输入 "0" 与带前后空格的数字）应正常通过校验', () => {
    assert.equal(validateNumberInput('0', 0, 40), undefined);
    assert.equal(parseValidatedNumberInput('0', 0, 40), 0);

    assert.equal(validateNumberInput(' 0 ', 0, 1), undefined);
    assert.equal(parseValidatedNumberInput(' 0 ', 0, 1), 0);

    assert.equal(validateNumberInput('40', 0, 40), undefined);
    assert.equal(parseValidatedNumberInput('40', 0, 40), 40);

    assert.equal(validateNumberInput('0.2', 0.2, 3), undefined);
    assert.equal(parseValidatedNumberInput('0.2', 0.2, 3), 0.2);

    assert.equal(validateNumberInput('3', 0.2, 3), undefined);
    assert.equal(parseValidatedNumberInput('3', 0.2, 3), 3);
  });

  it('CSS 颜色输入校验器应接受合法色值并拦截空白、非法格式与注入载荷', () => {
    for (const valid of ['#00e5ff', ' #ff3399 ', 'rgb(0, 229, 255)', 'cyan', 'rebeccapurple']) {
      assert.equal(validateCssColorInput(valid), undefined);
      assert.equal(parseValidatedCssColorInput(valid), valid.trim());
    }

    for (const invalid of ['', '   ', 'notacolor', 'red; } body { display: none; }', 'rgb(0,0,0))']) {
      const msg = validateCssColorInput(invalid);
      assert.ok(typeof msg === 'string' && msg.length > 0);
      assert.equal(parseValidatedCssColorInput(invalid), undefined);
    }
  });

  it('字体族输入校验器应允许空字符串以恢复默认，并拦截注入字符、空段与引号失配', () => {
    assert.equal(validateFontFamilyInput(''), undefined);
    assert.equal(parseValidatedFontFamilyInput('   '), '');

    for (const valid of [
      '"HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
      'JetBrains Mono, monospace',
      'sans-serif',
    ]) {
      assert.equal(validateFontFamilyInput(valid), undefined);
      assert.equal(parseValidatedFontFamilyInput(` ${valid} `), valid);
    }

    for (const invalid of [
      '"Unclosed Font, sans-serif',
      'Arial; } body { color: red; }',
      'Arial, , sans-serif',
      'Arial !important',
      '@import url(x)',
    ]) {
      const msg = validateFontFamilyInput(invalid);
      assert.ok(typeof msg === 'string' && msg.length > 0);
      assert.equal(parseValidatedFontFamilyInput(invalid), undefined);
    }
  });

  it('CSS 选择器输入校验器应允许空字符串以禁用光效，并拦截伪元素、悬空组合符与注入载荷', () => {
    assert.equal(validateCssSelectorInput(''), undefined);
    assert.equal(parseValidatedCssSelectorInput('   '), '');

    for (const valid of [
      'span.mtk8',
      'span.mtk4, span.mtk8',
      '.view-line > span.mtk6',
    ]) {
      assert.equal(validateCssSelectorInput(valid), undefined);
      assert.equal(parseValidatedCssSelectorInput(` ${valid} `), valid);
    }

    for (const invalid of [
      'span.mtk8::after',
      'span.mtk8:before',
      'span.mtk8 >',
      '> span.mtk8',
      'span.mtk8; } body { display: none; }',
      'span.mtk8 !important',
      'span[data-x="unclosed]',
    ]) {
      const msg = validateCssSelectorInput(invalid);
      assert.ok(typeof msg === 'string' && msg.length > 0);
      assert.equal(parseValidatedCssSelectorInput(invalid), undefined);
    }
  });
});
