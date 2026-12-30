import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { InjectorError } from '../src/injector/errors';
import {
  getStandardInstallRoots,
  resolveWorkbenchHtmlPath,
} from '../src/injector/pathResolver';

function createMockFs(files: string[], dirs: string[] = []) {
  const fileSet = new Set(files);
  const dirSet = new Set(dirs);
  return {
    existsSync: (p: string) => fileSet.has(p) || dirSet.has(p),
    isDirectory: (p: string) => dirSet.has(p),
  };
}

describe('路径探测器（injector/pathResolver）', () => {
  it('应优先采用用户手动指定的 workbench.html 文件路径', () => {
    const customFile = '/custom/vscode/workbench.esm.html';
    const mockFs = createMockFs([customFile]);
    const resolved = resolveWorkbenchHtmlPath({
      customPath: customFile,
      appRoot: '/ignored/app',
      platform: 'linux',
      ...mockFs,
    });

    assert.equal(resolved.workbenchHtmlPath, customFile);
    assert.equal(resolved.source, 'custom');
  });

  it('当用户手动指定安装目录（如 macOS .app）时应自动拼接内部 workbench 路径', () => {
    const appDir = '/Applications/Cursor.app';
    const expected =
      '/Applications/Cursor.app/Contents/Resources/app/out/vs/code/electron-sandbox/workbench/workbench.esm.html';
    const mockFs = createMockFs([expected], [appDir]);
    const resolved = resolveWorkbenchHtmlPath({
      customPath: appDir,
      platform: 'darwin',
      ...mockFs,
    });

    assert.equal(resolved.workbenchHtmlPath, expected);
    assert.equal(resolved.source, 'custom');
  });

  it('手动路径无效时应抛出 CUSTOM_PATH_INVALID 错误', () => {
    const mockFs = createMockFs([]);
    assert.throws(
      () =>
        resolveWorkbenchHtmlPath({
          customPath: '/does/not/exist',
          platform: 'linux',
          ...mockFs,
        }),
      (err: unknown) => {
        assert.ok(err instanceof InjectorError);
        assert.equal(err.code, 'CUSTOM_PATH_INVALID');
        assert.match(err.toUserMessage(), /teririStyle\.workbenchHtmlPath/);
        return true;
      },
    );
  });

  it('未指定自定义路径时应优先基于 appRoot 探测 workbench.esm.html 与 workbench.html', () => {
    const appRoot = '/usr/share/code/resources/app';
    const esmHtml =
      '/usr/share/code/resources/app/out/vs/code/electron-sandbox/workbench/workbench.esm.html';
    const mockFs = createMockFs([esmHtml]);

    const resolved = resolveWorkbenchHtmlPath({
      appRoot,
      platform: 'linux',
      ...mockFs,
    });

    assert.equal(resolved.workbenchHtmlPath, esmHtml);
    assert.equal(resolved.source, 'appRoot');
  });

  it('当 appRoot 未命中时应自动扫描 Windows / macOS / Linux 常见发行版安装路径', () => {
    // Windows (VSCodium)
    const winTarget =
      'C:\\Users\\Alice\\AppData\\Local\\Programs\\VSCodium\\resources\\app\\out\\vs\\code\\electron-sandbox\\workbench\\workbench.html';
    const winResolved = resolveWorkbenchHtmlPath({
      platform: 'win32',
      homeDir: 'C:\\Users\\Alice',
      env: { LOCALAPPDATA: 'C:\\Users\\Alice\\AppData\\Local' },
      ...createMockFs([winTarget]),
    });
    assert.equal(winResolved.workbenchHtmlPath, winTarget);
    assert.equal(winResolved.source, 'systemScan');

    // macOS (VS Code Insiders)
    const macTarget =
      '/Applications/Visual Studio Code - Insiders.app/Contents/Resources/app/out/vs/code/electron-sandbox/workbench/workbench.esm.html';
    const macResolved = resolveWorkbenchHtmlPath({
      platform: 'darwin',
      homeDir: '/Users/alice',
      ...createMockFs([macTarget]),
    });
    assert.equal(macResolved.workbenchHtmlPath, macTarget);
    assert.equal(macResolved.source, 'systemScan');

    // Linux (Cursor)
    const linuxTarget =
      '/usr/share/cursor/resources/app/out/vs/code/electron-sandbox/workbench/workbench.html';
    const linuxResolved = resolveWorkbenchHtmlPath({
      platform: 'linux',
      homeDir: '/home/alice',
      ...createMockFs([linuxTarget]),
    });
    assert.equal(linuxResolved.workbenchHtmlPath, linuxTarget);
    assert.equal(linuxResolved.source, 'systemScan');

    // Linux (Windsurf)
    const linuxWindsurfTarget =
      '/usr/share/windsurf/resources/app/out/vs/code/electron-sandbox/workbench/workbench.esm.html';
    const linuxWindsurfResolved = resolveWorkbenchHtmlPath({
      platform: 'linux',
      homeDir: '/home/alice',
      ...createMockFs([linuxWindsurfTarget]),
    });
    assert.equal(linuxWindsurfResolved.workbenchHtmlPath, linuxWindsurfTarget);
    assert.equal(linuxWindsurfResolved.source, 'systemScan');
  });

  it('各平台标准扫描列表应覆盖主流编辑器分支（含 Windsurf）', () => {
    const winRoots = getStandardInstallRoots('win32', {}, 'C:\\Users\\Test');
    assert.ok(winRoots.some((r) => r.includes('Microsoft VS Code')));
    assert.ok(winRoots.some((r) => r.includes('VSCodium')));
    assert.ok(winRoots.some((r) => r.includes('Cursor')));
    assert.ok(winRoots.some((r) => r.includes('Windsurf')));

    const macRoots = getStandardInstallRoots('darwin', {}, '/Users/test');
    assert.ok(macRoots.some((r) => r.includes('Visual Studio Code.app')));
    assert.ok(macRoots.some((r) => r.includes('VSCodium.app')));
    assert.ok(macRoots.some((r) => r.includes('Cursor.app')));
    assert.ok(macRoots.some((r) => r.includes('Windsurf.app')));

    const linuxRoots = getStandardInstallRoots('linux', {}, '/home/test');
    assert.ok(linuxRoots.some((r) => r.includes('/usr/share/code')));
    assert.ok(linuxRoots.some((r) => r.includes('/usr/share/codium')));
    assert.ok(linuxRoots.some((r) => r.includes('/usr/share/cursor')));
    assert.ok(linuxRoots.includes('/usr/share/windsurf'));
    assert.ok(linuxRoots.includes('/opt/windsurf'));
    assert.ok(linuxRoots.includes('/home/test/.local/share/windsurf'));
  });

  it('同时存在 electron-browser 与 electron-sandbox 入口时应优先返回 electron-browser', () => {
    const appRoot = '/usr/share/code/resources/app';
    const browserEsm =
      '/usr/share/code/resources/app/out/vs/code/electron-browser/workbench/workbench.esm.html';
    const sandboxEsm =
      '/usr/share/code/resources/app/out/vs/code/electron-sandbox/workbench/workbench.esm.html';

    const resolved = resolveWorkbenchHtmlPath({
      appRoot,
      platform: 'linux',
      ...createMockFs([sandboxEsm, browserEsm]),
    });

    assert.equal(resolved.workbenchHtmlPath, browserEsm);
    assert.equal(resolved.source, 'appRoot');
  });

  it('显式传入非空 appRoot 但未命中时应默认抛出 TARGET_NOT_FOUND 而非静默回退 systemScan，开启 allowSystemScanFallback 后允许回退', () => {
    const otherEditorHtml =
      '/usr/share/cursor/resources/app/out/vs/code/electron-browser/workbench/workbench.esm.html';
    const mockFs = createMockFs([otherEditorHtml]);

    assert.throws(
      () =>
        resolveWorkbenchHtmlPath({
          appRoot: '/opt/portable-vscode/resources/app',
          platform: 'linux',
          homeDir: '/home/alice',
          ...mockFs,
        }),
      (err: unknown) => {
        assert.ok(err instanceof InjectorError);
        assert.equal(err.code, 'TARGET_NOT_FOUND');
        assert.match(err.toUserMessage(), /teririStyle\.workbenchHtmlPath/);
        return true;
      },
    );

    const fallbackResolved = resolveWorkbenchHtmlPath({
      appRoot: '/opt/portable-vscode/resources/app',
      allowSystemScanFallback: true,
      platform: 'linux',
      homeDir: '/home/alice',
      ...mockFs,
    });
    assert.equal(fallbackResolved.workbenchHtmlPath, otherEditorHtml);
    assert.equal(fallbackResolved.source, 'systemScan');
  });

  it('customPath 应拒绝相对路径、包含 .. 的穿越路径及非 .html/.htm 普通文件，并接受大小写 .html/.htm 与 ~/ 展开路径', () => {
    const mockFs = createMockFs([
      'workbench.html',
      './workbench.html',
      '/etc/hosts',
      '/tmp/package.json',
      '/home/alice/vscode/workbench.HTML',
      '/custom/code/workbench.htm',
    ]);

    for (const invalidPath of [
      'workbench.html',
      './workbench.html',
      '/opt/code/../../etc/hosts',
      '~/../etc/hosts',
      '/etc/hosts',
      '/tmp/package.json',
    ]) {
      assert.throws(
        () =>
          resolveWorkbenchHtmlPath({
            customPath: invalidPath,
            platform: 'linux',
            homeDir: '/home/alice',
            ...mockFs,
          }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'CUSTOM_PATH_INVALID');
          return true;
        },
        `非法 customPath 应被拦截：${invalidPath}`,
      );
    }

    const homeExpanded = resolveWorkbenchHtmlPath({
      customPath: '~/vscode/workbench.HTML',
      platform: 'linux',
      homeDir: '/home/alice',
      ...mockFs,
    });
    assert.equal(homeExpanded.workbenchHtmlPath, '/home/alice/vscode/workbench.HTML');
    assert.equal(homeExpanded.source, 'custom');

    const htmResolved = resolveWorkbenchHtmlPath({
      customPath: '/custom/code/workbench.htm',
      platform: 'linux',
      homeDir: '/home/alice',
      ...mockFs,
    });
    assert.equal(htmResolved.workbenchHtmlPath, '/custom/code/workbench.htm');
    assert.equal(htmResolved.source, 'custom');
  });
});
