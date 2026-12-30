import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  applyCssToFile,
  cleanupAllInjectedFiles,
  deriveOwnerIdFromExtensionPath,
  getBackupPath,
  getLockPath,
  hasOwnerInjectedPath,
  normalizePathKey,
  readPersistedState,
  restoreFile,
} from '../src/injector/fileInjector';
import {
  buildPermissionGuidance,
  classifyFsError,
  InjectorError,
} from '../src/injector/errors';
import { isHtmlPatched } from '../src/injector/htmlPatcher';

const CLEAN_HTML = '<!DOCTYPE html><html><head><title>Code</title></head><body></body></html>\n';

describe('文件级注入与备份恢复引擎（injector/fileInjector）', () => {
  it('首次注入应创建纯净备份，二次更新保持原备份，还原后完全一致并删除备份', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-injector-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      const first = await applyCssToFile(targetPath, '.v1 { blur: 10px; }', { stateFilePath });
      assert.equal(first.action, 'injected');
      assert.equal(first.backupCreated, true);
      assert.equal(fs.readFileSync(getBackupPath(targetPath), 'utf8'), CLEAN_HTML);
      assert.equal(isHtmlPatched(fs.readFileSync(targetPath, 'utf8')), true);
      assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, [targetPath]);

      const second = await applyCssToFile(targetPath, '.v2 { blur: 20px; }', { stateFilePath });
      assert.equal(second.action, 'updated');
      assert.equal(second.backupCreated, false);
      assert.equal(fs.readFileSync(getBackupPath(targetPath), 'utf8'), CLEAN_HTML);
      assert.ok(fs.readFileSync(targetPath, 'utf8').includes('.v2'));
      assert.ok(!fs.readFileSync(targetPath, 'utf8').includes('.v1'));

      const restored = await restoreFile(targetPath, { stateFilePath });
      assert.equal(restored.action, 'restored');
      assert.equal(fs.readFileSync(targetPath, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(getBackupPath(targetPath)), false);
      assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, []);

      const secondRestore = await restoreFile(targetPath, { stateFilePath });
      assert.equal(secondRestore.action, 'noop');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('当 VS Code 升级覆盖为新纯净文件后再次注入，应自动刷新备份为新版本原始内容', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-upgrade-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      await applyCssToFile(targetPath, '.v1 {}', { stateFilePath });

      // 模拟 VS Code 自动升级覆盖了 workbench.html
      const upgradedHtml = '<!DOCTYPE html><html><head><title>Code v2</title></head><body></body></html>\n';
      fs.writeFileSync(targetPath, upgradedHtml, 'utf8');

      const reapplied = await applyCssToFile(targetPath, '.v2 {}', { stateFilePath });
      assert.equal(reapplied.action, 'injected');
      assert.equal(reapplied.backupCreated, true);
      assert.equal(fs.readFileSync(getBackupPath(targetPath), 'utf8'), upgradedHtml);

      await restoreFile(targetPath, { stateFilePath });
      assert.equal(fs.readFileSync(targetPath, 'utf8'), upgradedHtml);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('即使备份文件被手动删除，仍应通过注释标记干净还原', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-nobackup-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      await applyCssToFile(targetPath, '.v1 {}', { stateFilePath });
      fs.unlinkSync(getBackupPath(targetPath));

      const res = await restoreFile(targetPath, { stateFilePath });
      assert.equal(res.action, 'restored');
      assert.equal(fs.readFileSync(targetPath, 'utf8'), CLEAN_HTML);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('当备份文件存在但内容为空或仅含空白时，restoreFile 不得覆写为空而应清理损坏备份并回退标记剥离还原', async () => {
    for (const corruptedBackup of ['', '   \n\t  ']) {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-empty-backup-'));
      const targetPath = path.join(tmpDir, 'workbench.html');
      const stateFilePath = path.join(tmpDir, 'state.json');
      fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

      try {
        await applyCssToFile(targetPath, '.v1 { opacity: 0.9; }', { stateFilePath });
        const backupPath = getBackupPath(targetPath);
        // 模拟异常截断导致 0 字节或纯空白损坏备份
        fs.writeFileSync(backupPath, corruptedBackup, 'utf8');

        const res = await restoreFile(targetPath, { stateFilePath });
        assert.equal(res.action, 'restored');
        assert.equal(fs.readFileSync(targetPath, 'utf8'), CLEAN_HTML);
        assert.equal(isHtmlPatched(fs.readFileSync(targetPath, 'utf8')), false);
        assert.equal(fs.existsSync(backupPath), false);
        assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, []);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  });

  it('cleanupAllInjectedFiles 在未指定 ownerId 时应向后兼容地批量还原所有已记录路径', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-cleanup-'));
    const fileA = path.join(tmpDir, 'a.html');
    const fileB = path.join(tmpDir, 'b.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(fileA, CLEAN_HTML, 'utf8');
    fs.writeFileSync(fileB, CLEAN_HTML, 'utf8');

    try {
      await applyCssToFile(fileA, '.a {}', { stateFilePath });
      await applyCssToFile(fileB, '.b {}', { stateFilePath });

      const summary = await cleanupAllInjectedFiles({ stateFilePath });
      assert.equal(summary.failed.length, 0);
      assert.equal(summary.restored.length, 2);
      assert.equal(fs.readFileSync(fileA, 'utf8'), CLEAN_HTML);
      assert.equal(fs.readFileSync(fileB, 'utf8'), CLEAN_HTML);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('VS Code 升级替换为新版纯净文件后保留旧备份时，restoreFile 与 cleanupAllInjectedFiles 均不得覆写新版文件', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-upgrade-restore-'));
    const fileDirect = path.join(tmpDir, 'workbench-direct.html');
    const fileUninstall = path.join(tmpDir, 'workbench-uninstall.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    const oldHtml = '<!DOCTYPE html><html><head><title>Code v1</title></head><body></body></html>\n';
    const upgradedHtml =
      '<!DOCTYPE html><html><head><title>Code v2 (upgraded)</title></head><body><main>new</main></body></html>\n';

    fs.writeFileSync(fileDirect, oldHtml, 'utf8');
    fs.writeFileSync(fileUninstall, oldHtml, 'utf8');

    try {
      await applyCssToFile(fileDirect, '.v1 {}', { stateFilePath });
      await applyCssToFile(fileUninstall, '.v1 {}', { stateFilePath });

      // 模拟 VS Code 自动升级将两个 workbench.html 覆盖为新版纯净文件，同时旧 .teriri-backup 仍残留
      fs.writeFileSync(fileDirect, upgradedHtml, 'utf8');
      fs.writeFileSync(fileUninstall, upgradedHtml, 'utf8');
      assert.equal(fs.existsSync(getBackupPath(fileDirect)), true);
      assert.equal(fs.existsSync(getBackupPath(fileUninstall)), true);

      // 1) 直接禁用还原（restoreFile）：禁止用旧备份覆写新版文件，清理陈旧备份与状态并返回 noop
      const directResult = await restoreFile(fileDirect, { stateFilePath });
      assert.equal(directResult.action, 'noop');
      assert.equal(fs.readFileSync(fileDirect, 'utf8'), upgradedHtml);
      assert.equal(fs.existsSync(getBackupPath(fileDirect)), false);
      assert.ok(!readPersistedState(stateFilePath).injectedPaths.includes(fileDirect));

      // 2) 卸载钩子批量清理（cleanupAllInjectedFiles）：同样禁止覆写新版文件，清理陈旧备份与状态
      const cleanupSummary = await cleanupAllInjectedFiles({ stateFilePath });
      assert.equal(cleanupSummary.failed.length, 0);
      assert.deepEqual(cleanupSummary.restored, []);
      assert.equal(fs.readFileSync(fileUninstall, 'utf8'), upgradedHtml);
      assert.equal(fs.existsSync(getBackupPath(fileUninstall)), false);
      assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, []);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('目标文件已删除但陈旧备份仍存在时，restoreFile 应抛出 TARGET_NOT_FOUND 而非重建目标文件', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-missing-target-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      await applyCssToFile(targetPath, '.v1 {}', { stateFilePath });
      fs.unlinkSync(targetPath);
      assert.equal(fs.existsSync(getBackupPath(targetPath)), true);

      await assert.rejects(
        () => restoreFile(targetPath, { stateFilePath }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'TARGET_NOT_FOUND');
          return true;
        },
      );
      assert.equal(fs.existsSync(targetPath), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('遇到不存在文件、权限错误与 EBUSY 时应抛出带中文操作指引的结构化 InjectorError', async () => {
    await assert.rejects(
      () => applyCssToFile('/nonexistent/path/workbench.html', '.x {}'),
      (err: unknown) => {
        assert.ok(err instanceof InjectorError);
        assert.equal(err.code, 'TARGET_NOT_FOUND');
        assert.match(err.toUserMessage(), /未找到目标文件/);
        return true;
      },
    );

    const eacces = Object.assign(new Error('permission denied'), { code: 'EACCES' });
    const winErr = classifyFsError(eacces, 'C:\\Program Files\\Microsoft VS Code\\workbench.html', 'win32');
    assert.equal(winErr.code, 'PERMISSION_DENIED');
    assert.match(winErr.guidance, /管理员身份/);

    const macErr = classifyFsError(eacces, '/Applications/Visual Studio Code.app/workbench.html', 'darwin');
    assert.equal(macErr.code, 'PERMISSION_DENIED');
    assert.match(macErr.guidance, /sudo chown -R "\$\(whoami\)" "\/Applications\/Visual Studio Code\.app"/);

    const linuxErr = classifyFsError(eacces, '/usr/share/code/workbench.html', 'linux');
    assert.equal(linuxErr.code, 'PERMISSION_DENIED');
    assert.match(linuxErr.guidance, /sudo chown "\$\(whoami\)" "\/usr\/share\/code" "\/usr\/share\/code\/workbench\.html"/);
    assert.match(linuxErr.guidance, /sudo chmod u\+w "\/usr\/share\/code" "\/usr\/share\/code\/workbench\.html"/);

    const ebusy = Object.assign(new Error('resource busy'), { code: 'EBUSY' });
    const busyErr = classifyFsError(ebusy, 'C:\\Code\\workbench.html', 'win32');
    assert.equal(busyErr.code, 'FILE_BUSY');
    assert.match(busyErr.guidance, /杀毒软件|文件索引|其他编辑器窗口/);

    const guidance = buildPermissionGuidance('/opt/windsurf/resources/app/workbench.html', 'linux');
    assert.ok(guidance.includes('/opt/windsurf/resources/app'));
  });

  it('相同 CSS 重复注入应返回 noop 跳过写盘，且原子写入不残留临时文件与锁文件', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-noop-atomic-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      const first = await applyCssToFile(targetPath, '.same { opacity: 1; }', { stateFilePath });
      assert.equal(first.action, 'injected');
      const contentAfterFirst = fs.readFileSync(targetPath, 'utf8');

      const second = await applyCssToFile(targetPath, '.same { opacity: 1; }', { stateFilePath });
      assert.equal(second.action, 'noop');
      assert.equal(second.backupCreated, false);
      assert.equal(fs.readFileSync(targetPath, 'utf8'), contentAfterFirst);

      // 目录中不应残留任何临时文件或锁文件
      const entries = fs.readdirSync(tmpDir);
      assert.ok(!entries.some((name) => name.includes('.teriri-tmp-')));
      assert.ok(!entries.some((name) => name.endsWith('.teriri-lock')));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('目标文件内容为空时应拒绝创建备份并抛出 IO_ERROR', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-empty-guard-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, '   \n\t  ', 'utf8');

    try {
      await assert.rejects(
        () => applyCssToFile(targetPath, '.a {}', { stateFilePath }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'IO_ERROR');
          assert.match(err.message, /为空/);
          return true;
        },
      );
      assert.equal(fs.existsSync(getBackupPath(targetPath)), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('遗留的过期锁文件应被自动回收，注入与还原可正常完成', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-stale-lock-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    const lockPath = getLockPath(fs.realpathSync(targetPath));
    fs.writeFileSync(lockPath, JSON.stringify({ pid: 999999, token: 'stale-token', createdAt: 0 }), 'utf8');
    const staleDate = new Date(Date.now() - 30_000);
    fs.utimesSync(lockPath, staleDate, staleDate);

    try {
      const res = await applyCssToFile(targetPath, '.recovered {}', { stateFilePath });
      assert.equal(res.action, 'injected');
      assert.equal(fs.existsSync(lockPath), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('只读父目录首次注入失败时，权限指引应指向已存在的 targetPath 与父目录而非 .teriri-backup', async () => {
    if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) {
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-readonly-dir-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');
    fs.chmodSync(tmpDir, 0o555);

    try {
      await assert.rejects(
        () => applyCssToFile(targetPath, '.ro {}', { stateFilePath, platform: 'linux' }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'PERMISSION_DENIED');
          assert.equal(err.targetPath, targetPath);
          assert.ok(!err.guidance.includes('.teriri-backup'));
          assert.ok(!err.guidance.includes('.teriri-lock'));
          assert.ok(err.guidance.includes(tmpDir));
          assert.ok(err.guidance.includes(targetPath));
          return true;
        },
      );
    } finally {
      fs.chmodSync(tmpDir, 0o755);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('目标文件为符号链接时应就地更新真实目标并保留链接类型；悬空符号链接应抛出 TARGET_NOT_FOUND', async () => {
    if (process.platform === 'win32') {
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-symlink-'));
    const realDir = path.join(tmpDir, 'real');
    const linkDir = path.join(tmpDir, 'link');
    fs.mkdirSync(realDir, { recursive: true });
    fs.mkdirSync(linkDir, { recursive: true });

    const realTarget = path.join(realDir, 'workbench.esm.html');
    const symlinkTarget = path.join(linkDir, 'workbench.esm.html');
    const danglingLink = path.join(linkDir, 'dangling.html');
    const stateFilePath = path.join(tmpDir, 'state.json');

    fs.writeFileSync(realTarget, CLEAN_HTML, 'utf8');
    fs.symlinkSync(realTarget, symlinkTarget);
    fs.symlinkSync(path.join(realDir, 'missing.html'), danglingLink);

    try {
      const injected = await applyCssToFile(symlinkTarget, '.symlink-test { opacity: 0.8; }', {
        stateFilePath,
      });
      assert.equal(injected.action, 'injected');
      // 符号链接本身必须保持为符号链接，而非被普通文件替换
      assert.equal(fs.lstatSync(symlinkTarget).isSymbolicLink(), true);
      assert.equal(isHtmlPatched(fs.readFileSync(realTarget, 'utf8')), true);

      const restored = await restoreFile(symlinkTarget, { stateFilePath });
      assert.equal(restored.action, 'restored');
      assert.equal(fs.lstatSync(symlinkTarget).isSymbolicLink(), true);
      assert.equal(fs.readFileSync(realTarget, 'utf8'), CLEAN_HTML);

      await assert.rejects(
        () => applyCssToFile(danglingLink, '.dangling {}', { stateFilePath }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'TARGET_NOT_FOUND');
          return true;
        },
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('非 Windows 平台原子写入与还原应完整保留目标文件的自定义 POSIX 权限位（0o600）', async () => {
    if (process.platform === 'win32') {
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-posix-mode-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');
    fs.chmodSync(targetPath, 0o600);

    try {
      await applyCssToFile(targetPath, '.mode-test { color: cyan; }', { stateFilePath });
      assert.equal(fs.statSync(targetPath).mode & 0o777, 0o600);

      await restoreFile(targetPath, { stateFilePath });
      assert.equal(fs.statSync(targetPath).mode & 0o777, 0o600);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Windows 平台 rename 遇瞬态 EPERM/EBUSY 应指数退避重试成功，耗尽后归类为 FILE_BUSY 而非 PERMISSION_DENIED', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-win-retry-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      // 1. 模拟目标文件 rename 前 2 次分别抛出 EPERM 与 EBUSY，第 3 次成功
      const sleepCalls: number[] = [];
      let targetRenameAttempts = 0;
      const flakyRename = (oldPath: string, newPath: string): void => {
        if (path.resolve(newPath) === path.resolve(targetPath)) {
          targetRenameAttempts += 1;
          if (targetRenameAttempts === 1) {
            throw Object.assign(new Error('transient EPERM'), { code: 'EPERM' });
          }
          if (targetRenameAttempts === 2) {
            throw Object.assign(new Error('transient EBUSY'), { code: 'EBUSY' });
          }
        }
        fs.renameSync(oldPath, newPath);
      };

      const res = await applyCssToFile(targetPath, '.win-retry { opacity: 0.9; }', {
        stateFilePath,
        platform: 'win32',
        renameFn: flakyRename,
        sleepFn: async (ms) => {
          sleepCalls.push(ms);
        },
      });
      assert.equal(res.action, 'injected');
      assert.deepEqual(sleepCalls, [20, 40]);

      // 2. 模拟 rename 持续抛出 EPERM 直至 4 次重试耗尽，应归类为 FILE_BUSY（含杀毒软件/索引指引）
      const exhaustedSleepCalls: number[] = [];
      const alwaysEpermRename = (oldPath: string, newPath: string): void => {
        if (path.resolve(newPath) === path.resolve(targetPath)) {
          throw Object.assign(new Error('persistent EPERM'), { code: 'EPERM' });
        }
        fs.renameSync(oldPath, newPath);
      };

      await assert.rejects(
        () =>
          applyCssToFile(targetPath, '.win-exhausted {}', {
            stateFilePath,
            platform: 'win32',
            renameFn: alwaysEpermRename,
            sleepFn: async (ms) => {
              exhaustedSleepCalls.push(ms);
            },
          }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'FILE_BUSY');
          assert.match(err.guidance, /杀毒软件|文件索引/);
          return true;
        },
      );
      assert.deepEqual(exhaustedSleepCalls, [20, 40, 80, 160]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('等待跨进程文件锁期间不得阻塞 Node.js 事件循环定时器，且并发回收过期锁不误删新锁', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-async-lock-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    const lockPath = getLockPath(fs.realpathSync(targetPath));

    try {
      // 1. 先写入一个活跃锁，120ms 后释放；期间 25ms 定时器应正常触发多次（证明非阻塞）
      fs.writeFileSync(
        lockPath,
        JSON.stringify({ pid: process.pid, token: 'external-holder', createdAt: Date.now() }),
        'utf8',
      );
      let tickCount = 0;
      const ticker = setInterval(() => {
        tickCount += 1;
      }, 25);
      const releaseTimer = setTimeout(() => {
        if (fs.existsSync(lockPath)) {
          fs.unlinkSync(lockPath);
        }
      }, 120);

      try {
        const res = await applyCssToFile(targetPath, '.nonblocking {}', {
          stateFilePath,
          lockTimeoutMs: 1_500,
          lockStaleMs: 10_000,
        });
        assert.equal(res.action, 'injected');
        assert.ok(tickCount >= 2, `等待锁期间事件循环定时器应正常触发，实际触发次数：${tickCount}`);
      } finally {
        clearInterval(ticker);
        clearTimeout(releaseTimer);
      }

      // 2. 写入过期锁并并发启动两个写入请求，两者均应安全串行完成且不留残余锁
      fs.writeFileSync(
        lockPath,
        JSON.stringify({ pid: 999998, token: 'expired-token', createdAt: 0 }),
        'utf8',
      );
      const staleTime = new Date(Date.now() - 30_000);
      fs.utimesSync(lockPath, staleTime, staleTime);

      const [r1, r2] = await Promise.all([
        applyCssToFile(targetPath, '.concurrent-a {}', {
          stateFilePath,
          lockStaleMs: 1_000,
          lockTimeoutMs: 2_000,
        }),
        applyCssToFile(targetPath, '.concurrent-b {}', {
          stateFilePath,
          lockStaleMs: 1_000,
          lockTimeoutMs: 2_000,
        }),
      ]);
      assert.ok(r1.action === 'updated' || r1.action === 'noop');
      assert.ok(r2.action === 'updated' || r2.action === 'noop');
      assert.equal(fs.existsSync(lockPath), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('状态模型 v2 应自动迁移旧版 v1 state.json，并支持多编辑器独立路径与共享路径的安全隔离卸载', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-state-v2-'));
    const stateFilePath = path.join(tmpDir, 'state.json');

    const vscodeHtml = path.join(tmpDir, 'vscode-workbench.esm.html');
    const cursorHtml = path.join(tmpDir, 'cursor-workbench.esm.html');
    const sharedHtml = path.join(tmpDir, 'shared-workbench.html');
    const legacyHtml = path.join(tmpDir, 'legacy-workbench.html');

    for (const file of [vscodeHtml, cursorHtml, sharedHtml, legacyHtml]) {
      fs.writeFileSync(file, CLEAN_HTML, 'utf8');
    }

    const vscodeOwnerId = deriveOwnerIdFromExtensionPath(
      path.join(tmpDir, 'vscode', 'extensions', 'teriri.vscode-teriri-custom-style-1.0.0'),
    );
    const cursorOwnerId = deriveOwnerIdFromExtensionPath(
      path.join(tmpDir, 'cursor', 'extensions', 'teriri.vscode-teriri-custom-style-1.0.0'),
    );

    try {
      // 1. 写入旧版 v1 state.json，验证自动迁移到 legacyPaths
      fs.writeFileSync(
        stateFilePath,
        JSON.stringify({
          injectedPaths: [vscodeHtml, legacyHtml],
          updatedAt: '2026-01-01T00:00:00.000Z',
        }),
        'utf8',
      );
      const migrated = readPersistedState(stateFilePath);
      assert.equal(migrated.version, 2);
      assert.deepEqual(migrated.owners, {});
      assert.deepEqual(migrated.legacyPaths, [vscodeHtml, legacyHtml]);

      // 2. VS Code 认领 vscodeHtml（从 legacyPaths 移除），并同时与 Cursor 注入各自独立路径与共享路径
      await applyCssToFile(vscodeHtml, '.vscode {}', {
        stateFilePath,
        ownerId: vscodeOwnerId,
        appRoot: path.join(tmpDir, 'vscode-app'),
      });
      await applyCssToFile(cursorHtml, '.cursor {}', {
        stateFilePath,
        ownerId: cursorOwnerId,
        appRoot: path.join(tmpDir, 'cursor-app'),
      });
      await applyCssToFile(sharedHtml, '.shared-v1 {}', {
        stateFilePath,
        ownerId: vscodeOwnerId,
      });
      await applyCssToFile(sharedHtml, '.shared-v2 {}', {
        stateFilePath,
        ownerId: cursorOwnerId,
      });

      const afterBoth = readPersistedState(stateFilePath);
      assert.equal(afterBoth.version, 2);
      assert.ok(afterBoth.owners[vscodeOwnerId]);
      assert.ok(afterBoth.owners[cursorOwnerId]);
      assert.deepEqual(afterBoth.legacyPaths, [legacyHtml]);

      // 3. 仅卸载 Cursor：
      //    - cursorHtml 应被还原且备份被删除；
      //    - vscodeHtml 与其备份必须保持完好；
      //    - sharedHtml 因仍被 VS Code 引用，必须保持已注入且备份完好；
      //    - legacyHtml 因仍有其他活跃归属者，暂不清理。
      const cursorCleanup = await cleanupAllInjectedFiles({
        stateFilePath,
        ownerId: cursorOwnerId,
      });
      assert.equal(cursorCleanup.failed.length, 0);
      assert.deepEqual(cursorCleanup.restored, [cursorHtml]);
      assert.equal(fs.readFileSync(cursorHtml, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(getBackupPath(cursorHtml)), false);

      assert.equal(isHtmlPatched(fs.readFileSync(vscodeHtml, 'utf8')), true);
      assert.equal(fs.existsSync(getBackupPath(vscodeHtml)), true);
      assert.equal(isHtmlPatched(fs.readFileSync(sharedHtml, 'utf8')), true);
      assert.equal(fs.existsSync(getBackupPath(sharedHtml)), true);

      const afterCursorUninstall = readPersistedState(stateFilePath);
      assert.equal(afterCursorUninstall.owners[cursorOwnerId], undefined);
      assert.ok(afterCursorUninstall.owners[vscodeOwnerId]);
      assert.deepEqual(afterCursorUninstall.legacyPaths, [legacyHtml]);

      // 4. 卸载最后一个活跃归属者 VS Code：
      //    - vscodeHtml 与 sharedHtml 均应被还原且备份删除；
      //    - 已无其他活跃归属者，legacyPaths 同步清理。
      const vscodeCleanup = await cleanupAllInjectedFiles({
        stateFilePath,
        ownerId: vscodeOwnerId,
      });
      assert.equal(vscodeCleanup.failed.length, 0);
      assert.ok(vscodeCleanup.restored.includes(vscodeHtml));
      assert.ok(vscodeCleanup.restored.includes(sharedHtml));
      assert.equal(fs.readFileSync(vscodeHtml, 'utf8'), CLEAN_HTML);
      assert.equal(fs.readFileSync(sharedHtml, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(getBackupPath(vscodeHtml)), false);
      assert.equal(fs.existsSync(getBackupPath(sharedHtml)), false);

      const finalState = readPersistedState(stateFilePath);
      assert.deepEqual(finalState.owners, {});
      assert.deepEqual(finalState.legacyPaths, []);
      assert.deepEqual(finalState.injectedPaths, []);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('多编辑器并发写入同一 state.json 时应通过独立状态锁串行化，无 JSON 损坏与归属丢失', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-state-concurrent-'));
    const stateFilePath = path.join(tmpDir, 'state.json');
    const editorCount = 6;
    const targets: Array<{ ownerId: string; htmlPath: string }> = [];

    for (let i = 0; i < editorCount; i += 1) {
      const htmlPath = path.join(tmpDir, `editor-${i}.html`);
      fs.writeFileSync(htmlPath, CLEAN_HTML, 'utf8');
      targets.push({
        ownerId: path.join(tmpDir, `editor-${i}`, 'extensions'),
        htmlPath,
      });
    }

    try {
      await Promise.all(
        targets.map((item, idx) =>
          applyCssToFile(item.htmlPath, `.editor-${idx} { opacity: 0.9; }`, {
            stateFilePath,
            ownerId: item.ownerId,
          }),
        ),
      );

      const rawJson = JSON.parse(fs.readFileSync(stateFilePath, 'utf8')) as {
        version: number;
        owners: Record<string, { injectedPaths: string[] }>;
      };
      assert.equal(rawJson.version, 2);
      assert.equal(Object.keys(rawJson.owners).length, editorCount);
      for (const item of targets) {
        assert.deepEqual(rawJson.owners[item.ownerId]?.injectedPaths, [item.htmlPath]);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('只读软链目录指向可写物理文件时，主备份应落在真实文件同目录且不报 PERMISSION_DENIED，同时兼容清理旧版软链目录遗留备份', async () => {
    if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) {
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-ro-symlink-'));
    const realDir = path.join(tmpDir, 'real');
    const linkDir = path.join(tmpDir, 'link-ro');
    fs.mkdirSync(realDir, { recursive: true });
    fs.mkdirSync(linkDir, { recursive: true });

    const realTarget = path.join(realDir, 'workbench.esm.html');
    const symlinkTarget = path.join(linkDir, 'workbench.esm.html');
    const stateFilePath = path.join(tmpDir, 'state.json');

    fs.writeFileSync(realTarget, CLEAN_HTML, 'utf8');
    fs.symlinkSync(realTarget, symlinkTarget);
    fs.chmodSync(linkDir, 0o555);

    try {
      const realResolved = fs.realpathSync(realTarget);
      const realBackupPath = getBackupPath(realResolved);
      const legacyBackupPath = getBackupPath(symlinkTarget);

      // 1. 在只读软链目录场景下注入与还原均不应抛出 PERMISSION_DENIED
      const injected = await applyCssToFile(symlinkTarget, '.ro-symlink { opacity: 0.9; }', {
        stateFilePath,
        platform: 'linux',
      });
      assert.equal(injected.action, 'injected');
      assert.equal(injected.backupPath, realBackupPath);
      assert.equal(fs.existsSync(realBackupPath), true);
      assert.equal(fs.existsSync(legacyBackupPath), false);
      assert.equal(isHtmlPatched(fs.readFileSync(realTarget, 'utf8')), true);

      const restored = await restoreFile(symlinkTarget, {
        stateFilePath,
        platform: 'linux',
      });
      assert.equal(restored.action, 'restored');
      assert.equal(fs.readFileSync(realTarget, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(realBackupPath), false);

      // 2. 兼容读取与清理旧版软链目录遗留备份（恢复目录可写以模拟历史版本遗留的 legacyBackupPath）
      fs.chmodSync(linkDir, 0o755);
      await applyCssToFile(symlinkTarget, '.legacy-backup-test {}', { stateFilePath });
      // 删除真实路径备份，仅保留旧版软链路径备份
      fs.unlinkSync(realBackupPath);
      fs.writeFileSync(legacyBackupPath, CLEAN_HTML, 'utf8');

      const restoredFromLegacy = await restoreFile(symlinkTarget, { stateFilePath });
      assert.equal(restoredFromLegacy.action, 'restored');
      assert.equal(fs.readFileSync(realTarget, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(legacyBackupPath), false);
    } finally {
      fs.chmodSync(linkDir, 0o755);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('多编辑器分别通过软链与真实路径注入同一物理文件时，先卸载软链侧不得误清空物理文件，全部卸载后应安全还原', async () => {
    if (process.platform === 'win32') {
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-symlink-owners-'));
    const realDir = path.join(tmpDir, 'real');
    const linkDir = path.join(tmpDir, 'link');
    fs.mkdirSync(realDir, { recursive: true });
    fs.mkdirSync(linkDir, { recursive: true });

    const realTarget = path.join(realDir, 'workbench.esm.html');
    const symlinkTarget = path.join(linkDir, 'workbench.esm.html');
    const stateFilePath = path.join(tmpDir, 'state.json');

    fs.writeFileSync(realTarget, CLEAN_HTML, 'utf8');
    fs.symlinkSync(realTarget, symlinkTarget);

    const editorAOwner = deriveOwnerIdFromExtensionPath(
      path.join(tmpDir, 'editor-a', 'extensions', 'teriri-1.0.0'),
    );
    const editorBOwner = deriveOwnerIdFromExtensionPath(
      path.join(tmpDir, 'editor-b', 'extensions', 'teriri-1.0.0'),
    );

    try {
      // 软链路径与真实路径应归一化为同一去重键
      assert.equal(normalizePathKey(symlinkTarget), normalizePathKey(realTarget));
      // 不存在的路径应安全回退至 path.resolve
      const missingPath = path.join(tmpDir, 'not-exist.html');
      assert.equal(normalizePathKey(missingPath), path.resolve(missingPath));

      // 编辑器 A 通过软链注入，编辑器 B 通过真实路径注入
      await applyCssToFile(symlinkTarget, '.shared-a {}', {
        stateFilePath,
        ownerId: editorAOwner,
      });
      await applyCssToFile(realTarget, '.shared-b {}', {
        stateFilePath,
        ownerId: editorBOwner,
      });

      assert.equal(
        hasOwnerInjectedPath(realTarget, { stateFilePath, ownerId: editorAOwner }),
        true,
      );
      assert.equal(
        hasOwnerInjectedPath(symlinkTarget, { stateFilePath, ownerId: editorBOwner }),
        true,
      );

      // 仅卸载编辑器 A：物理文件仍被 B 持有，不得被还原，仅移除 A 的归属记录
      const cleanupA = await cleanupAllInjectedFiles({
        stateFilePath,
        ownerId: editorAOwner,
      });
      assert.equal(cleanupA.failed.length, 0);
      assert.deepEqual(cleanupA.restored, []);
      assert.equal(isHtmlPatched(fs.readFileSync(realTarget, 'utf8')), true);
      assert.equal(fs.existsSync(getBackupPath(fs.realpathSync(realTarget))), true);
      assert.equal(
        hasOwnerInjectedPath(realTarget, { stateFilePath, ownerId: editorAOwner }),
        false,
      );
      assert.equal(
        hasOwnerInjectedPath(realTarget, { stateFilePath, ownerId: editorBOwner }),
        true,
      );

      // 继续卸载最后一个归属者编辑器 B：物理文件应被安全还原并清理备份
      const cleanupB = await cleanupAllInjectedFiles({
        stateFilePath,
        ownerId: editorBOwner,
      });
      assert.equal(cleanupB.failed.length, 0);
      assert.equal(cleanupB.restored.length, 1);
      assert.equal(fs.readFileSync(realTarget, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(getBackupPath(fs.realpathSync(realTarget))), false);
      assert.deepEqual(readPersistedState(stateFilePath).owners, {});
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('父目录为符号链接时，首次注入与补建备份不得误删新建的 .teriri-backup，且还原后应完整恢复并清理备份', async () => {
    if (process.platform === 'win32') {
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-symlink-parent-'));
    const realDir = path.join(tmpDir, 'realDir');
    const linkDir = path.join(tmpDir, 'linkDir');
    fs.mkdirSync(realDir, { recursive: true });
    fs.symlinkSync(realDir, linkDir);

    const realTarget = path.join(realDir, 'workbench.html');
    const linkTarget = path.join(linkDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(realTarget, CLEAN_HTML, 'utf8');

    try {
      const realBackupPath = getBackupPath(fs.realpathSync(realTarget));
      const linkBackupPath = getBackupPath(linkTarget);

      // 首次注入前两处备份文件均尚不存在，normalizePathKey 应通过父目录真实路径归一化为同一键
      assert.equal(fs.existsSync(realBackupPath), false);
      assert.equal(fs.existsSync(linkBackupPath), false);
      assert.equal(normalizePathKey(linkBackupPath), normalizePathKey(realBackupPath));

      // 1. 首次注入：新建的纯净备份必须保留且内容与原始纯净文件一致
      const first = await applyCssToFile(linkTarget, '.symlink-parent-v1 { opacity: 0.9; }', {
        stateFilePath,
      });
      assert.equal(first.action, 'injected');
      assert.equal(first.backupCreated, true);
      assert.equal(fs.existsSync(realBackupPath), true);
      assert.equal(fs.existsSync(linkBackupPath), true);
      assert.equal(fs.readFileSync(realBackupPath, 'utf8'), CLEAN_HTML);
      assert.equal(isHtmlPatched(fs.readFileSync(linkTarget, 'utf8')), true);

      // 2. 删除备份后再次注入（命中已注入但备份缺失的补建分支）：补建备份同样不得被误删
      fs.unlinkSync(realBackupPath);
      assert.equal(fs.existsSync(realBackupPath), false);

      const rebuilt = await applyCssToFile(linkTarget, '.symlink-parent-v2 { opacity: 0.85; }', {
        stateFilePath,
      });
      assert.equal(rebuilt.action, 'updated');
      assert.equal(rebuilt.backupCreated, true);
      assert.equal(fs.existsSync(realBackupPath), true);
      assert.equal(fs.readFileSync(realBackupPath, 'utf8'), CLEAN_HTML);

      // 3. 还原目标文件：应完整恢复原始内容并清理备份与状态记录
      const restored = await restoreFile(linkTarget, { stateFilePath });
      assert.equal(restored.action, 'restored');
      assert.equal(fs.readFileSync(realTarget, 'utf8'), CLEAN_HTML);
      assert.equal(fs.readFileSync(linkTarget, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(realBackupPath), false);
      assert.equal(fs.existsSync(linkBackupPath), false);
      assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, []);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
