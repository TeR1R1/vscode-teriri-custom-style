import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  loadLegacyActiveStyleAsset,
  loadLegacyListActiveAnimationAsset,
  loadLegacyScrollingAnimationAsset,
  loadLegacyTabAnimationAsset,
  loadLegacyWindowTransitionAsset,
  resolveAssetsRoot,
} from '../src/styles/legacyAssets';

const REPO_ROOT = resolveAssetsRoot();

describe('旧版 CSS 资产正则替换加载器（styles/legacyAssets）', () => {
  it('loadLegacyActiveStyleAsset 应命中真实资产并将固定 4px 替换为 --teriri-list-radius', () => {
    const css = loadLegacyActiveStyleAsset(REPO_ROOT);
    assert.ok(css.length > 0);
    assert.ok(css.includes('border-radius: var(--teriri-list-radius)'));
    assert.ok(!/border-radius:\s*4px\b/.test(css));
  });

  it('loadLegacyTabAnimationAsset 应对 flip / scale / slide 三套资产均命中时长与缓动变量替换', () => {
    for (const style of ['flip', 'scale', 'slide'] as const) {
      const css = loadLegacyTabAnimationAsset(REPO_ROOT, style);
      assert.ok(css.length > 0, `tabStyle=${style} 输出不应为空`);
      assert.ok(
        css.includes('var(--teriri-duration-base) var(--teriri-easing)'),
        `tabStyle=${style} 未替换统一时长与缓动变量`,
      );
      assert.ok(
        !/animation:\s*[a-zA-Z0-9_-]+\s+300ms\s*;/.test(css),
        `tabStyle=${style} 仍残留硬编码 300ms 动画声明`,
      );
    }
  });

  it('loadLegacyListActiveAnimationAsset 应命中真实资产并替换为合成层变量过渡', () => {
    const css = loadLegacyListActiveAnimationAsset(REPO_ROOT);
    assert.ok(css.length > 0);
    assert.ok(
      css.includes(
        'transition: transform var(--teriri-duration-base) var(--teriri-easing), opacity var(--teriri-duration-fast) var(--teriri-easing);',
      ),
    );
    assert.ok(!/transition:\s*transform 300ms,\s*opacity 200ms;/.test(css));
  });

  it('loadLegacyScrollingAnimationAsset 应命中真实资产并替换硬编码 200ms', () => {
    const css = loadLegacyScrollingAnimationAsset(REPO_ROOT);
    assert.ok(css.length > 0);
    assert.ok(
      css.includes(
        'animation: scrollingAnimation4 var(--teriri-duration-fast) var(--teriri-easing);',
      ),
    );
    assert.ok(!/animation:\s*scrollingAnimation4\s+200ms;/.test(css));
  });

  it('loadLegacyWindowTransitionAsset 应命中真实资产并替换硬编码 300ms 且注入缓动变量', () => {
    const css = loadLegacyWindowTransitionAsset(REPO_ROOT);
    assert.ok(css.length > 0);
    assert.ok(css.includes('transition-duration: var(--teriri-duration-base);'));
    assert.ok(css.includes('transition-timing-function: var(--teriri-easing);'));
    assert.ok(!/transition-duration:\s*300ms;/.test(css));
  });

  it('当资产目录不存在时，5 个加载函数均应安全回退为空字符串而不抛错', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-no-assets-'));
    try {
      assert.equal(loadLegacyActiveStyleAsset(emptyDir), '');
      assert.equal(loadLegacyTabAnimationAsset(emptyDir, 'flip'), '');
      assert.equal(loadLegacyTabAnimationAsset(emptyDir, 'scale'), '');
      assert.equal(loadLegacyTabAnimationAsset(emptyDir, 'slide'), '');
      assert.equal(loadLegacyListActiveAnimationAsset(emptyDir), '');
      assert.equal(loadLegacyScrollingAnimationAsset(emptyDir), '');
      assert.equal(loadLegacyWindowTransitionAsset(emptyDir), '');
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});
