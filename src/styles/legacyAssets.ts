import * as fs from 'fs';
import * as path from 'path';
import { TabAnimationStyle } from '../types';

/**
 * 探测仓库/扩展根目录（兼容 dist/ 打包产物、src/ 源码目录与测试编译目录 out-test/）。
 */
export function resolveAssetsRoot(explicitRoot?: string): string {
  const candidates = [
    explicitRoot,
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '../..'),
    path.resolve(__dirname, '../../..'),
    process.cwd(),
  ].filter((item): item is string => Boolean(item));

  for (const candidate of candidates) {
    if (
      fs.existsSync(path.join(candidate, 'Animate')) &&
      fs.existsSync(path.join(candidate, 'Style'))
    ) {
      return candidate;
    }
  }

  return explicitRoot || path.resolve(__dirname, '..');
}

function readAssetIfExists(assetsRoot: string, relativePath: string): string | null {
  const fullPath = path.join(assetsRoot, relativePath);
  try {
    if (fs.existsSync(fullPath)) {
      return fs.readFileSync(fullPath, 'utf8').trim();
    }
  } catch {
    // 读取失败时回退到空，由调用方处理
  }
  return null;
}

/**
 * 复用现有仓库中的 Style/Active/index.css，并将固定圆角替换为 CSS 变量。
 */
export function loadLegacyActiveStyleAsset(assetsRoot: string): string {
  const content = readAssetIfExists(assetsRoot, path.join('Style', 'Active', 'index.css'));
  if (!content) {
    return '';
  }
  return content.replace(/border-radius:\s*4px/g, 'border-radius: var(--teriri-list-radius)');
}

/**
 * 复用现有仓库中的 Animate/Tabs/index-{flip,scale,slide}.css，并注入统一时长与缓动变量。
 */
export function loadLegacyTabAnimationAsset(
  assetsRoot: string,
  style: TabAnimationStyle,
): string {
  const fileMap: Record<TabAnimationStyle, string> = {
    flip: path.join('Animate', 'Tabs', 'index-flip.css'),
    scale: path.join('Animate', 'Tabs', 'index-scale.css'),
    slide: path.join('Animate', 'Tabs', 'index-slide.css'),
  };

  const content = readAssetIfExists(assetsRoot, fileMap[style]);
  if (!content) {
    return '';
  }

  return content.replace(
    /animation:\s*([a-zA-Z0-9_-]+)\s+300ms\s*;/g,
    'animation: $1 var(--teriri-duration-base) var(--teriri-easing);',
  );
}

/**
 * 复用现有仓库中的 Animate/Active/index.css（列表聚焦与悬停缩放动画）。
 */
export function loadLegacyListActiveAnimationAsset(assetsRoot: string): string {
  const content = readAssetIfExists(assetsRoot, path.join('Animate', 'Active', 'index.css'));
  if (!content) {
    return '';
  }
  return content.replace(
    /transition:\s*translateX 300ms,\s*scale 300ms,\s*width 200ms;/g,
    'transition: transform var(--teriri-duration-base) var(--teriri-easing), scale var(--teriri-duration-base) var(--teriri-easing), width var(--teriri-duration-fast) var(--teriri-easing);',
  );
}

/**
 * 复用现有仓库中的 Animate/Scrolling/index.css（列表行侧滑入场动画）。
 */
export function loadLegacyScrollingAnimationAsset(assetsRoot: string): string {
  const content = readAssetIfExists(assetsRoot, path.join('Animate', 'Scrolling', 'index.css'));
  if (!content) {
    return '';
  }
  return content.replace(
    /animation:\s*scrollingAnimation4\s+200ms;/g,
    'animation: scrollingAnimation4 var(--teriri-duration-fast) var(--teriri-easing);',
  );
}

/**
 * 复用现有仓库中的 Animate/Misc/index.css（窗口分割区平滑平移过渡动画）。
 */
export function loadLegacyWindowTransitionAsset(assetsRoot: string): string {
  const content = readAssetIfExists(assetsRoot, path.join('Animate', 'Misc', 'index.css'));
  if (!content) {
    return '';
  }
  return content.replace(
    /transition-duration:\s*300ms;/g,
    'transition-duration: var(--teriri-duration-base);\n  transition-timing-function: var(--teriri-easing);',
  );
}
