import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  applyCssToFile,
  cleanupAllInjectedFiles,
  getBackupPath,
  readPersistedState,
  restoreFile,
} from '../src/injector/fileInjector';
import { classifyFsError, InjectorError } from '../src/injector/errors';
import { isHtmlPatched } from '../src/injector/htmlPatcher';

const CLEAN_HTML = '<!DOCTYPE html><html><head><title>Code</title></head><body></body></html>\n';

describe('文件级注入与备份恢复引擎（injector/fileInjector）', () => {
  it('首次注入应创建纯净备份，二次更新保持原备份，还原后完全一致并删除备份', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-injector-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      const first = applyCssToFile(targetPath, '.v1 { blur: 10px; }', { stateFilePath });
      assert.equal(first.action, 'injected');
      assert.equal(first.backupCreated, true);
      assert.equal(fs.readFileSync(getBackupPath(targetPath), 'utf8'), CLEAN_HTML);
      assert.equal(isHtmlPatched(fs.readFileSync(targetPath, 'utf8')), true);
      assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, [targetPath]);

      const second = applyCssToFile(targetPath, '.v2 { blur: 20px; }', { stateFilePath });
      assert.equal(second.action, 'updated');
      assert.equal(second.backupCreated, false);
      assert.equal(fs.readFileSync(getBackupPath(targetPath), 'utf8'), CLEAN_HTML);
      assert.ok(fs.readFileSync(targetPath, 'utf8').includes('.v2'));
      assert.ok(!fs.readFileSync(targetPath, 'utf8').includes('.v1'));

      const restored = restoreFile(targetPath, { stateFilePath });
      assert.equal(restored.action, 'restored');
      assert.equal(fs.readFileSync(targetPath, 'utf8'), CLEAN_HTML);
      assert.equal(fs.existsSync(getBackupPath(targetPath)), false);
      assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, []);

      const secondRestore = restoreFile(targetPath, { stateFilePath });
      assert.equal(secondRestore.action, 'noop');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('当 VS Code 升级覆盖为新纯净文件后再次注入，应自动刷新备份为新版本原始内容', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-upgrade-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      applyCssToFile(targetPath, '.v1 {}', { stateFilePath });

      // 模拟 VS Code 自动升级覆盖了 workbench.html
      const upgradedHtml = '<!DOCTYPE html><html><head><title>Code v2</title></head><body></body></html>\n';
      fs.writeFileSync(targetPath, upgradedHtml, 'utf8');

      const reapplied = applyCssToFile(targetPath, '.v2 {}', { stateFilePath });
      assert.equal(reapplied.action, 'injected');
      assert.equal(reapplied.backupCreated, true);
      assert.equal(fs.readFileSync(getBackupPath(targetPath), 'utf8'), upgradedHtml);

      restoreFile(targetPath, { stateFilePath });
      assert.equal(fs.readFileSync(targetPath, 'utf8'), upgradedHtml);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('即使备份文件被手动删除，仍应通过注释标记干净还原', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-nobackup-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      applyCssToFile(targetPath, '.v1 {}', { stateFilePath });
      fs.unlinkSync(getBackupPath(targetPath));

      const res = restoreFile(targetPath, { stateFilePath });
      assert.equal(res.action, 'restored');
      assert.equal(fs.readFileSync(targetPath, 'utf8'), CLEAN_HTML);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('cleanupAllInjectedFiles 应批量还原所有已记录的注入路径（卸载钩子）', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-cleanup-'));
    const fileA = path.join(tmpDir, 'a.html');
    const fileB = path.join(tmpDir, 'b.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(fileA, CLEAN_HTML, 'utf8');
    fs.writeFileSync(fileB, CLEAN_HTML, 'utf8');

    try {
      applyCssToFile(fileA, '.a {}', { stateFilePath });
      applyCssToFile(fileB, '.b {}', { stateFilePath });

      const summary = cleanupAllInjectedFiles({ stateFilePath });
      assert.equal(summary.failed.length, 0);
      assert.equal(summary.restored.length, 2);
      assert.equal(fs.readFileSync(fileA, 'utf8'), CLEAN_HTML);
      assert.equal(fs.readFileSync(fileB, 'utf8'), CLEAN_HTML);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('VS Code 升级替换为新版纯净文件后保留旧备份时，restoreFile 与 cleanupAllInjectedFiles 均不得覆写新版文件', () => {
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
      applyCssToFile(fileDirect, '.v1 {}', { stateFilePath });
      applyCssToFile(fileUninstall, '.v1 {}', { stateFilePath });

      // 模拟 VS Code 自动升级将两个 workbench.html 覆盖为新版纯净文件，同时旧 .teriri-backup 仍残留
      fs.writeFileSync(fileDirect, upgradedHtml, 'utf8');
      fs.writeFileSync(fileUninstall, upgradedHtml, 'utf8');
      assert.equal(fs.existsSync(getBackupPath(fileDirect)), true);
      assert.equal(fs.existsSync(getBackupPath(fileUninstall)), true);

      // 1) 直接禁用还原（restoreFile）：禁止用旧备份覆写新版文件，清理陈旧备份与状态并返回 noop
      const directResult = restoreFile(fileDirect, { stateFilePath });
      assert.equal(directResult.action, 'noop');
      assert.equal(fs.readFileSync(fileDirect, 'utf8'), upgradedHtml);
      assert.equal(fs.existsSync(getBackupPath(fileDirect)), false);
      assert.ok(!readPersistedState(stateFilePath).injectedPaths.includes(fileDirect));

      // 2) 卸载钩子批量清理（cleanupAllInjectedFiles）：同样禁止覆写新版文件，清理陈旧备份与状态
      const cleanupSummary = cleanupAllInjectedFiles({ stateFilePath });
      assert.equal(cleanupSummary.failed.length, 0);
      assert.deepEqual(cleanupSummary.restored, []);
      assert.equal(fs.readFileSync(fileUninstall, 'utf8'), upgradedHtml);
      assert.equal(fs.existsSync(getBackupPath(fileUninstall)), false);
      assert.deepEqual(readPersistedState(stateFilePath).injectedPaths, []);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('目标文件已删除但陈旧备份仍存在时，restoreFile 应抛出 TARGET_NOT_FOUND 而非重建目标文件', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-missing-target-'));
    const targetPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(targetPath, CLEAN_HTML, 'utf8');

    try {
      applyCssToFile(targetPath, '.v1 {}', { stateFilePath });
      fs.unlinkSync(targetPath);
      assert.equal(fs.existsSync(getBackupPath(targetPath)), true);

      assert.throws(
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

  it('遇到不存在文件与权限错误时应抛出带中文操作指引的结构化 InjectorError', () => {
    assert.throws(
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
    assert.match(macErr.guidance, /sudo chown/);

    const linuxErr = classifyFsError(eacces, '/usr/share/code/workbench.html', 'linux');
    assert.equal(linuxErr.code, 'PERMISSION_DENIED');
    assert.match(linuxErr.guidance, /sudo chmod/);
  });
});
