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
    assert.equal(watcher.getState().status, 'retrying');
    assert.equal(errors.length, 1);
    assert.equal(errors[0].targetPath, path.resolve(missingPath));

    watcher.dispose();
    assert.equal(watcher.getState().status, 'idle');
  });

  it('应拒绝相对路径与目录路径并记录清晰中文错误且进入 error 状态', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-watch-invalid-'));
    const errors: Array<{ error: Error; targetPath: string }> = [];
    const watcher = new CustomCssWatcher({
      onChange: () => {},
      onError: (error, targetPath) => {
        errors.push({ error, targetPath });
      },
    });

    try {
      watcher.update('./relative/custom.css', true);
      assert.equal(watcher.isWatching, false);
      assert.equal(watcher.getState().status, 'error');
      assert.match(watcher.getState().lastError ?? '', /必须为绝对路径或以 ~\/ 开头/);
      assert.equal(errors.length, 1);

      watcher.update(tmpDir, true);
      assert.equal(watcher.isWatching, false);
      assert.equal(watcher.getState().status, 'error');
      assert.match(watcher.getState().lastError ?? '', /指向了目录而非文件/);
      assert.equal(errors.length, 2);
    } finally {
      watcher.dispose();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('应通过 fs.realpathSync 解析符号链接真实目标，修改源文件时触发 onChange', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-watch-symlink-'));
    const realDir = path.join(tmpDir, 'real');
    const linkDir = path.join(tmpDir, 'link');
    fs.mkdirSync(realDir);
    fs.mkdirSync(linkDir);

    const realFile = path.join(realDir, 'source.css');
    const linkFile = path.join(linkDir, 'linked.css');
    fs.writeFileSync(realFile, '.sym { opacity: 0.5; }\n', 'utf8');
    fs.symlinkSync(realFile, linkFile);

    const changedPaths: string[] = [];
    const watcher = new CustomCssWatcher({
      onChange: (resolvedPath) => {
        changedPaths.push(resolvedPath);
      },
    });

    try {
      watcher.update(linkFile, true);
      assert.equal(watcher.isWatching, true);
      assert.equal(watcher.currentPath, path.resolve(linkFile));
      assert.equal(watcher.getState().realTargetPath, fs.realpathSync(realFile));

      fs.writeFileSync(realFile, '.sym { opacity: 0.9; }\n', 'utf8');
      const fired = await waitUntil(() =>
        changedPaths.includes(path.resolve(linkFile)),
      );
      assert.equal(fired, true, '修改符号链接指向的真实文件应触发 onChange');
    } finally {
      watcher.dispose();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('父目录初始缺失时应按退避间隔延迟重试并在目录就绪后恢复监听；达到重试上限应进入 error 状态，stop/dispose 后不再重试', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-watch-retry-'));
    const delayedDir = path.join(tmpDir, 'delayed');
    const delayedFile = path.join(delayedDir, 'custom.css');

    const changedPaths: string[] = [];
    const watcher = new CustomCssWatcher({
      onChange: (resolvedPath) => {
        changedPaths.push(resolvedPath);
      },
      retryBaseDelayMs: 30,
      retryMaxDelayMs: 60,
      maxRetries: 4,
    });

    try {
      watcher.update(delayedFile, true);
      assert.equal(watcher.getState().status, 'retrying');
      assert.equal(watcher.getState().retryCount, 1);

      // 延迟创建父目录与目标文件，等待自动恢复为 watching
      fs.mkdirSync(delayedDir);
      fs.writeFileSync(delayedFile, '.retry { opacity: 0.5; }\n', 'utf8');

      const recovered = await waitUntil(() => watcher.isWatching, 1000);
      assert.equal(recovered, true, '父目录就绪后应通过延迟重试自动恢复监听');
      assert.equal(watcher.getState().status, 'watching');
      assert.equal(watcher.getState().lastError, undefined);
      assert.equal(watcher.getState().retryCount, 0);

      fs.writeFileSync(delayedFile, '.retry { opacity: 0.9; }\n', 'utf8');
      const fired = await waitUntil(() =>
        changedPaths.includes(path.resolve(delayedFile)),
      );
      assert.equal(fired, true);

      // 达到重试上限后切入 error 状态
      let errorCalls = 0;
      const exhaustedWatcher = new CustomCssWatcher({
        onChange: () => {},
        onError: () => {
          errorCalls += 1;
        },
        retryBaseDelayMs: 15,
        retryMaxDelayMs: 20,
        maxRetries: 2,
      });
      const neverExists = path.join(tmpDir, 'never-created-dir', 'missing.css');
      exhaustedWatcher.update(neverExists, true);
      const reachedError = await waitUntil(
        () => exhaustedWatcher.getState().status === 'error',
        1000,
      );
      assert.equal(reachedError, true);
      assert.equal(exhaustedWatcher.getState().retryCount, 2);
      assert.ok(exhaustedWatcher.getState().lastError);
      assert.equal(errorCalls, 3);
      exhaustedWatcher.dispose();

      // stop() 后取消排队中的重试定时器，不再产生后续回调
      let stoppedErrorCalls = 0;
      const stoppedWatcher = new CustomCssWatcher({
        onChange: () => {},
        onError: () => {
          stoppedErrorCalls += 1;
        },
        retryBaseDelayMs: 25,
        retryMaxDelayMs: 50,
        maxRetries: 5,
      });
      stoppedWatcher.update(neverExists, true);
      assert.equal(stoppedErrorCalls, 1);
      stoppedWatcher.stop();
      assert.equal(stoppedWatcher.getState().status, 'idle');
      await sleep(80);
      assert.equal(stoppedErrorCalls, 1, 'stop() 后不应继续触发延迟重试');
      stoppedWatcher.dispose();
    } finally {
      watcher.dispose();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('在 retrying 重试退避期间，相同路径重复调用 update() 应保持幂等，不重置退避或重复触发错误回调', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-watch-retrying-idempotent-'));
    const delayedDir = path.join(tmpDir, 'pending');
    const delayedFile = path.join(delayedDir, 'custom.css');
    const otherFile = path.join(tmpDir, 'other.css');
    fs.writeFileSync(otherFile, '.other {}', 'utf8');

    let watchAttempts = 0;
    let errorCalls = 0;
    let stateChanges = 0;
    const wrappedWatch: typeof fs.watch = ((
      ...args: Parameters<typeof fs.watch>
    ) => {
      watchAttempts += 1;
      return fs.watch(...args);
    }) as typeof fs.watch;

    const watcher = new CustomCssWatcher({
      onChange: () => {},
      onError: () => {
        errorCalls += 1;
      },
      onStateChange: () => {
        stateChanges += 1;
      },
      watchFactory: wrappedWatch,
      retryBaseDelayMs: 60,
      retryMaxDelayMs: 240,
      maxRetries: 4,
    });

    try {
      // 首次挂载因父目录缺失进入 retrying（retryCount = 1）
      watcher.update(delayedFile, true);
      assert.equal(watcher.getState().status, 'retrying');
      assert.equal(watcher.getState().retryCount, 1);
      assert.equal(watchAttempts, 1);
      assert.equal(errorCalls, 1);
      assert.equal(stateChanges, 1);

      // 模拟用户修改无关 teririStyle.* 配置触发重复 update(samePath, true)
      watcher.update(delayedFile, true);
      watcher.update(`  ${delayedFile}  `, true);
      assert.equal(watcher.getState().status, 'retrying');
      assert.equal(watcher.getState().retryCount, 1, '同路径重复 update 不应重置 retryCount');
      assert.equal(watchAttempts, 1, '同路径重复 update 不应打断退避并立刻重连');
      assert.equal(errorCalls, 1, '同路径重复 update 不应重复触发 onError');
      assert.equal(stateChanges, 1, '同路径重复 update 不应额外触发 onStateChange');

      // 目录就绪后，原退避定时器仍应按计划自动恢复为 watching
      fs.mkdirSync(delayedDir);
      fs.writeFileSync(delayedFile, '.recovered {}', 'utf8');
      const recovered = await waitUntil(() => watcher.isWatching, 1000);
      assert.equal(recovered, true, '保留的退避定时器应在目录就绪后正常恢复监听');
      assert.equal(watcher.getState().status, 'watching');
      assert.equal(watcher.getState().retryCount, 0);

      // 若处于 retrying 时切换到不同路径，应正常取消旧退避并立即挂载新路径
      const anotherMissing = path.join(tmpDir, 'still-missing', 'a.css');
      watcher.update(anotherMissing, true);
      assert.equal(watcher.getState().status, 'retrying');
      assert.equal(watcher.getState().retryCount, 1);

      watcher.update(otherFile, true);
      assert.equal(watcher.getState().status, 'watching');
      assert.equal(watcher.currentPath, path.resolve(otherFile));
    } finally {
      watcher.dispose();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
