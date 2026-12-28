import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DebouncedTaskRunner } from '../src/config/autoSync';
import { CustomCssWatcher } from '../src/services/customCssWatcher';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 1500,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return true;
    }
    await sleep(25);
  }
  return predicate();
}

describe('外部自定义 CSS 受控文件监听器（services/customCssWatcher）', () => {
  it('应监听目标文件的直接写入与原子重命名保存，并忽略同目录无关文件，配合防抖合并连续保存', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-watch-test-'));
    const targetFile = path.join(tmpDir, 'custom.css');
    const otherFile = path.join(tmpDir, 'unrelated.css');
    fs.writeFileSync(targetFile, '.a { color: red; }\n', 'utf8');

    const rawEvents: string[] = [];
    let debouncedRuns = 0;
    const runner = new DebouncedTaskRunner(() => {
      debouncedRuns += 1;
    }, 80);

    const watcher = new CustomCssWatcher({
      onChange: (resolvedPath) => {
        rawEvents.push(resolvedPath);
        runner.schedule();
      },
    });

    try {
      watcher.update(targetFile, true);
      assert.equal(watcher.isWatching, true);
      assert.equal(watcher.currentPath, path.resolve(targetFile));

      // 写入同目录无关文件不应触发
      fs.writeFileSync(otherFile, '.other { color: gray; }\n', 'utf8');
      await sleep(120);
      assert.equal(rawEvents.length, 0);
      assert.equal(debouncedRuns, 0);

      // 直接写入目标文件应触发并经防抖合并执行
      fs.writeFileSync(targetFile, '.a { color: blue; }\n', 'utf8');
      fs.writeFileSync(targetFile, '.a { color: green; }\n', 'utf8');
      const firedOnce = await waitUntil(() => debouncedRuns >= 1);
      assert.equal(firedOnce, true, '保存外部 CSS 后应触发防抖联动');
      assert.equal(debouncedRuns, 1);

      // 模拟编辑器原子保存（写入临时文件后重命名覆盖目标文件）
      const tempSwap = path.join(tmpDir, 'custom.css.tmp');
      fs.writeFileSync(tempSwap, '.a { color: purple; }\n', 'utf8');
      fs.renameSync(tempSwap, targetFile);

      const firedAtomic = await waitUntil(() => debouncedRuns >= 2);
      assert.equal(firedAtomic, true, '原子重命名替换保存后应持续触发监听');
    } finally {
      watcher.dispose();
      runner.dispose();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('路径切换、停用或 dispose() 时应彻底清理旧监听器，且不再响应后续文件修改', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-watch-switch-'));
    const fileA = path.join(tmpDir, 'a.css');
    const fileB = path.join(tmpDir, 'b.css');
    fs.writeFileSync(fileA, '.a {}', 'utf8');
    fs.writeFileSync(fileB, '.b {}', 'utf8');

    const changedPaths: string[] = [];
    const watcher = new CustomCssWatcher({
      onChange: (resolvedPath) => {
        changedPaths.push(resolvedPath);
      },
    });

    try {
      watcher.update(fileA, true);
      assert.equal(watcher.currentPath, path.resolve(fileA));

      // 切换到 fileB 后，修改 fileA 不再触发，修改 fileB 应触发
      watcher.update(fileB, true);
      assert.equal(watcher.currentPath, path.resolve(fileB));

      fs.writeFileSync(fileA, '.a { opacity: 0.5; }', 'utf8');
      await sleep(120);
      assert.equal(changedPaths.length, 0);

      fs.writeFileSync(fileB, '.b { opacity: 0.8; }', 'utf8');
      const firedB = await waitUntil(() =>
        changedPaths.includes(path.resolve(fileB)),
      );
      assert.equal(firedB, true);

      // 关闭监听或清空路径后停止监听
      watcher.update('', true);
      assert.equal(watcher.isWatching, false);
      assert.equal(watcher.currentPath, undefined);

      // 重新启用后 dispose，后续修改与再次 update 均不再激活
      watcher.update(fileB, true);
      assert.equal(watcher.isWatching, true);
      watcher.dispose();
      assert.equal(watcher.isWatching, false);

      const countAfterDispose = changedPaths.length;
      watcher.update(fileB, true);
      assert.equal(watcher.isWatching, false);
      fs.writeFileSync(fileB, '.b { opacity: 0.9; }', 'utf8');
      await sleep(120);
      assert.equal(changedPaths.length, countAfterDispose);
    } finally {
      watcher.dispose();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('父目录不存在或底层监听器报错时应安全降级，不抛出未捕获异常', () => {
    const errors: Array<{ error: Error; targetPath: string }> = [];
    const watcher = new CustomCssWatcher({
      onChange: () => {},
      onError: (error, targetPath) => {
        errors.push({ error, targetPath });
      },
    });

    const missingPath = path.join(
      os.tmpdir(),
      `teriri-nonexistent-dir-${Date.now()}`,
      'extra.css',
    );
    assert.doesNotThrow(() => {
      watcher.update(missingPath, true);
    });
    assert.equal(watcher.isWatching, false);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].targetPath, path.resolve(missingPath));

    watcher.dispose();
  });
});
