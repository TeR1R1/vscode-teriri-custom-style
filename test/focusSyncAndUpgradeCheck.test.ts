import { after, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import Module = require('module');
import * as os from 'os';
import * as path from 'path';
import type * as vscodeTypes from 'vscode';
import { applyCssToFile, getBackupPath } from '../src/injector/fileInjector';
import { isHtmlPatched } from '../src/injector/htmlPatcher';
import { BUTTON_LABELS } from '../src/ui/copy';

const CLEAN_HTML =
  '<!DOCTYPE html><html><head><title>Code</title></head><body></body></html>\n';

interface MockVscodeRuntime {
  uiKind: number;
  appRoot: string;
  focused: boolean;
  configValues: Record<string, unknown>;
  infoMessages: Array<{ message: string; items: string[] }>;
  warningMessages: string[];
  errorMessages: string[];
  nextInfoChoice: string | undefined;
  windowStateListeners: Array<(state: { focused: boolean }) => void>;
  registeredCommands: string[];
}

const runtime: MockVscodeRuntime = {
  uiKind: 1,
  appRoot: '',
  focused: true,
  configValues: {},
  infoMessages: [],
  warningMessages: [],
  errorMessages: [],
  nextInfoChoice: undefined,
  windowStateListeners: [],
  registeredCommands: [],
};

const vscodeMock = {
  UIKind: {
    Desktop: 1,
    Web: 2,
  },
  ConfigurationTarget: {
    Global: 1,
    Workspace: 2,
    WorkspaceFolder: 3,
  },
  ColorThemeKind: {
    Light: 1,
    Dark: 2,
    HighContrast: 3,
    HighContrastLight: 4,
  },
  StatusBarAlignment: {
    Left: 1,
    Right: 2,
  },
  ThemeColor: class ThemeColor {
    constructor(public readonly id: string) {}
  },
  MarkdownString: class MarkdownString {
    public isTrusted = false;
    constructor(public readonly value: string) {}
  },
  env: {
    get uiKind(): number {
      return runtime.uiKind;
    },
    get appRoot(): string {
      return runtime.appRoot;
    },
  },
  workspace: {
    getConfiguration: () => ({
      get: <T>(key: string): T | undefined =>
        runtime.configValues[key] as T | undefined,
      update: async (key: string, value: unknown): Promise<void> => {
        if (value === undefined) {
          delete runtime.configValues[key];
        } else {
          runtime.configValues[key] = value;
        }
      },
    }),
    onDidChangeConfiguration: () => ({
      dispose: () => undefined,
    }),
  },
  window: {
    get state(): { focused: boolean } {
      return { focused: runtime.focused };
    },
    activeColorTheme: {
      kind: 2,
    },
    onDidChangeActiveColorTheme: () => ({
      dispose: () => undefined,
    }),
    onDidChangeWindowState: (
      listener: (state: { focused: boolean }) => void,
    ) => {
      runtime.windowStateListeners.push(listener);
      return {
        dispose: () => {
          const idx = runtime.windowStateListeners.indexOf(listener);
          if (idx >= 0) {
            runtime.windowStateListeners.splice(idx, 1);
          }
        },
      };
    },
    createStatusBarItem: () => ({
      name: '',
      command: '',
      tooltip: undefined as unknown,
      backgroundColor: undefined as unknown,
      text: '',
      show: () => undefined,
      hide: () => undefined,
      dispose: () => undefined,
    }),
    showWarningMessage: async (message: string): Promise<undefined> => {
      runtime.warningMessages.push(message);
      return undefined;
    },
    showErrorMessage: async (message: string): Promise<undefined> => {
      runtime.errorMessages.push(message);
      return undefined;
    },
    showInformationMessage: async (
      message: string,
      ...items: string[]
    ): Promise<string | undefined> => {
      runtime.infoMessages.push({ message, items });
      return runtime.nextInfoChoice;
    },
  },
  commands: {
    registerCommand: (commandId: string) => {
      runtime.registeredCommands.push(commandId);
      return { dispose: () => undefined };
    },
    executeCommand: async (): Promise<undefined> => undefined,
  },
};

type ModuleLoader = (
  request: string,
  parent: NodeModule | undefined,
  isMain: boolean,
) => unknown;

const moduleWithLoad = Module as unknown as { _load: ModuleLoader };
const originalLoad = moduleWithLoad._load;
moduleWithLoad._load = function patchedLoad(
  request: string,
  parent: NodeModule | undefined,
  isMain: boolean,
): unknown {
  if (request === 'vscode') {
    return vscodeMock;
  }
  return originalLoad.call(this, request, parent, isMain);
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { StyleService } = require('../src/services/styleService') as typeof import('../src/services/styleService');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { activate } = require('../src/extension') as typeof import('../src/extension');

after(() => {
  moduleWithLoad._load = originalLoad;
});

function createMockContext(extensionPath: string): vscodeTypes.ExtensionContext {
  return {
    extensionPath,
    extension: { id: 'teriri.vscode-teriri-custom-style' },
    subscriptions: [],
  } as unknown as vscodeTypes.ExtensionContext;
}

function createConfigEvent(
  changedKeys: string[],
): vscodeTypes.ConfigurationChangeEvent {
  return {
    affectsConfiguration(section: string): boolean {
      return changedKeys.some(
        (key) =>
          key === section ||
          key.startsWith(`${section}.`) ||
          section.startsWith(`${key}.`),
      );
    },
  };
}

function resetRuntime(): void {
  runtime.uiKind = vscodeMock.UIKind.Desktop;
  runtime.appRoot = '';
  runtime.focused = true;
  runtime.configValues = {};
  runtime.infoMessages = [];
  runtime.warningMessages = [];
  runtime.errorMessages = [];
  runtime.nextInfoChoice = undefined;
  runtime.windowStateListeners = [];
  runtime.registeredCommands = [];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('失焦补同步、升级覆写自检、软链状态探测与扩展激活监听（StyleService & extension）', () => {
  it('失焦期间配置变更与外部 CSS 变更应登记待同步动作而不立即写盘，重聚焦后自动防抖补同步且多窗口不重复弹窗', async () => {
    resetRuntime();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-focus-sync-'));
    const htmlPath = path.join(tmpDir, 'workbench.esm.html');
    const customCssPath = path.join(tmpDir, 'custom.css');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(htmlPath, CLEAN_HTML, 'utf8');
    fs.writeFileSync(customCssPath, '.ext-v1 { opacity: 0.8; }\n', 'utf8');

    const prevStateEnv = process.env.TERIRI_STYLE_STATE_FILE;
    process.env.TERIRI_STYLE_STATE_FILE = stateFilePath;

    runtime.appRoot = tmpDir;
    runtime.focused = false;
    runtime.configValues = {
      enabled: true,
      autoApplyOnConfigChange: true,
      reloadStrategy: 'none',
      workbenchHtmlPath: htmlPath,
      customCssPath,
      'visual.blur': 12,
    };

    const extPath = path.join(tmpDir, 'vscode', 'extensions', 'teriri-1.0.0');
    const windowA = new StyleService(createMockContext(extPath));
    const windowB = new StyleService(createMockContext(extPath));

    try {
      // 1. 失焦期间修改配置：两窗口均仅登记 pendingFocusSyncAction，不写盘
      runtime.configValues['visual.blur'] = 24;
      const blurEvent = createConfigEvent(['teririStyle.visual.blur']);
      windowA.handleConfigurationChange(blurEvent);
      windowB.handleConfigurationChange(blurEvent);

      assert.deepEqual(windowA.getPendingFocusSyncAction(), {
        action: 'apply',
        reasonLabel: '检测到配置变更',
      });
      assert.deepEqual(windowB.getPendingFocusSyncAction(), {
        action: 'apply',
        reasonLabel: '检测到配置变更',
      });
      assert.equal(isHtmlPatched(fs.readFileSync(htmlPath, 'utf8')), false);

      // 2. 窗口 A 重新聚焦：防抖后执行一次写盘并发送一次通知
      runtime.focused = true;
      windowA.handleWindowStateChange({ focused: true, active: true });
      assert.equal(windowA.getPendingFocusSyncAction(), undefined);
      await sleep(750);

      const contentAfterA = fs.readFileSync(htmlPath, 'utf8');
      assert.equal(isHtmlPatched(contentAfterA), true);
      assert.ok(contentAfterA.includes('24px'));
      const infoCountAfterA = runtime.infoMessages.length;
      assert.equal(infoCountAfterA, 1);

      // 3. 窗口 B 随后聚焦：命中幂等 noop，不重复写盘且不重复弹窗
      windowB.handleWindowStateChange({ focused: true, active: true });
      await sleep(750);
      assert.equal(fs.readFileSync(htmlPath, 'utf8'), contentAfterA);
      assert.equal(runtime.infoMessages.length, infoCountAfterA);

      // 4. 失焦期间编辑外部 CSS 文件并保存：不立即写盘，重聚焦后自动补同步最新 CSS
      runtime.focused = false;
      fs.writeFileSync(customCssPath, '.ext-v2-focused-sync { opacity: 0.5; }\n', 'utf8');
      // 等待 CustomCssWatcher 捕获变更事件（250ms 防抖）
      await sleep(450);

      assert.deepEqual(windowA.getPendingFocusSyncAction(), {
        action: 'apply',
        reasonLabel: '检测到外部自定义 CSS 变更',
      });
      assert.equal(
        fs.readFileSync(htmlPath, 'utf8').includes('.ext-v2-focused-sync'),
        false,
      );

      runtime.focused = true;
      windowA.handleWindowStateChange({ focused: true, active: true });
      await sleep(750);
      assert.equal(
        fs.readFileSync(htmlPath, 'utf8').includes('.ext-v2-focused-sync'),
        true,
      );

      // 5. 失焦期间关闭全局总开关（enabled: false）：登记 restore，重聚焦后还原且第二窗口 noop 不重复弹窗
      runtime.focused = false;
      runtime.configValues.enabled = false;
      const disableEvent = createConfigEvent(['teririStyle.enabled']);
      windowA.handleConfigurationChange(disableEvent);
      windowB.handleConfigurationChange(disableEvent);
      assert.deepEqual(windowA.getPendingFocusSyncAction(), {
        action: 'restore',
        reasonLabel: '检测到配置变更',
      });
      assert.equal(isHtmlPatched(fs.readFileSync(htmlPath, 'utf8')), true);

      runtime.focused = true;
      const infoCountBeforeRestore = runtime.infoMessages.length;
      windowA.handleWindowStateChange({ focused: true, active: true });
      await sleep(750);
      assert.equal(fs.readFileSync(htmlPath, 'utf8'), CLEAN_HTML);
      assert.equal(runtime.infoMessages.length, infoCountBeforeRestore + 1);

      // 窗口 B 聚焦触发 restore 应命中 noop 静默返回，不增加通知
      windowB.handleWindowStateChange({ focused: true, active: true });
      await sleep(750);
      assert.equal(runtime.infoMessages.length, infoCountBeforeRestore + 1);
    } finally {
      windowA.dispose();
      windowB.dispose();
      if (prevStateEnv === undefined) {
        delete process.env.TERIRI_STYLE_STATE_FILE;
      } else {
        process.env.TERIRI_STYLE_STATE_FILE = prevStateEnv;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('手动执行 applyCurrentStyle、disableAndRestore、updateSettingsBatch 与 resetAllSettings 应清除已过期的失焦待同步标记', async () => {
    resetRuntime();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-clear-pending-'));
    const htmlPath = path.join(tmpDir, 'workbench.esm.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(htmlPath, CLEAN_HTML, 'utf8');

    const prevStateEnv = process.env.TERIRI_STYLE_STATE_FILE;
    process.env.TERIRI_STYLE_STATE_FILE = stateFilePath;

    runtime.appRoot = tmpDir;
    runtime.focused = false;
    runtime.configValues = {
      enabled: true,
      autoApplyOnConfigChange: true,
      reloadStrategy: 'none',
      workbenchHtmlPath: htmlPath,
      'visual.blur': 12,
    };

    const service = new StyleService(
      createMockContext(path.join(tmpDir, 'vscode', 'extensions', 'teriri-1.0.0')),
    );

    try {
      const registerPending = () => {
        runtime.focused = false;
        service.handleConfigurationChange(createConfigEvent(['teririStyle.visual.blur']));
        assert.ok(service.getPendingFocusSyncAction());
      };

      registerPending();
      await service.applyCurrentStyle();
      assert.equal(service.getPendingFocusSyncAction(), undefined);

      registerPending();
      await service.updateSettingsBatch({ 'visual.blur': 16 }, { applyAfter: false });
      assert.equal(service.getPendingFocusSyncAction(), undefined);

      registerPending();
      await service.disableAndRestore({ updateEnabledSetting: true });
      assert.equal(service.getPendingFocusSyncAction(), undefined);

      runtime.configValues.enabled = true;
      registerPending();
      await service.resetAllSettings();
      assert.equal(service.getPendingFocusSyncAction(), undefined);
    } finally {
      service.dispose();
      if (prevStateEnv === undefined) {
        delete process.env.TERIRI_STYLE_STATE_FILE;
      } else {
        process.env.TERIRI_STYLE_STATE_FILE = prevStateEnv;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('激活期升级覆写自检：历史注入被覆盖后应单次非阻塞提示并支持一键重应用，新用户不打扰，失焦窗口推迟至聚焦提示', async () => {
    resetRuntime();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-upgrade-check-'));
    const htmlPath = path.join(tmpDir, 'workbench.esm.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(htmlPath, CLEAN_HTML, 'utf8');

    const prevStateEnv = process.env.TERIRI_STYLE_STATE_FILE;
    process.env.TERIRI_STYLE_STATE_FILE = stateFilePath;

    const extPath = path.join(tmpDir, 'vscode', 'extensions', 'teriri-1.0.0');
    const ownerId = path.dirname(extPath);

    runtime.appRoot = tmpDir;
    runtime.focused = true;
    runtime.configValues = {
      enabled: true,
      autoApplyOnConfigChange: true,
      reloadStrategy: 'none',
      workbenchHtmlPath: htmlPath,
    };

    try {
      // 1. 全新用户（无 ownerId 历史注入记录）：不应弹窗打扰
      const freshService = new StyleService(createMockContext(extPath));
      try {
        const prompted = await freshService.checkForUpgradeOverwrite();
        assert.equal(prompted, false);
        assert.equal(runtime.infoMessages.length, 0);
      } finally {
        freshService.dispose();
      }

      // 2. 先正常注入一次（写入 ownerId 状态），再模拟 VS Code 自动升级将 HTML 覆写为新版纯净文件
      await applyCssToFile(htmlPath, '.before-upgrade {}', {
        stateFilePath,
        ownerId,
      });
      const upgradedHtml =
        '<!DOCTYPE html><html><head><title>Code Upgraded</title></head><body></body></html>\n';
      fs.writeFileSync(htmlPath, upgradedHtml, 'utf8');

      // 3. 失焦启动时应推迟弹窗，重聚焦后再展示单次提示；用户点击“重新应用样式”后应恢复注入
      runtime.focused = false;
      runtime.nextInfoChoice = BUTTON_LABELS.reapplyStyle;
      const deferredService = new StyleService(createMockContext(extPath));
      try {
        const promptedWhileUnfocused = await deferredService.checkForUpgradeOverwrite();
        assert.equal(promptedWhileUnfocused, false);
        assert.equal(runtime.infoMessages.length, 0);

        runtime.focused = true;
        deferredService.handleWindowStateChange({ focused: true, active: true });
        await sleep(50);

        // 应弹出带“重新应用样式”与“忽略”按钮的通知，并已完成重新注入
        const upgradePrompt = runtime.infoMessages.find((item) =>
          item.message.includes('更新后原有样式注入已被覆盖'),
        );
        assert.ok(upgradePrompt);
        assert.deepEqual(upgradePrompt.items, [
          BUTTON_LABELS.reapplyStyle,
          BUTTON_LABELS.ignore,
        ]);
        assert.equal(isHtmlPatched(fs.readFileSync(htmlPath, 'utf8')), true);

        // 同一会话内再次触发自检不得重复弹窗
        const secondPrompted = await deferredService.checkForUpgradeOverwrite();
        assert.equal(secondPrompted, false);
        assert.equal(
          runtime.infoMessages.filter((item) =>
            item.message.includes('更新后原有样式注入已被覆盖'),
          ).length,
          1,
        );
      } finally {
        deferredService.dispose();
      }
    } finally {
      if (prevStateEnv === undefined) {
        delete process.env.TERIRI_STYLE_STATE_FILE;
      } else {
        process.env.TERIRI_STYLE_STATE_FILE = prevStateEnv;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('inspectInjectionStatus 应基于软链真实路径检测备份是否存在，且 activate 应注册 onDidChangeWindowState 并异步触发自检', async () => {
    if (process.platform === 'win32') {
      return;
    }

    resetRuntime();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-activate-symlink-'));
    const realDir = path.join(tmpDir, 'real');
    const linkDir = path.join(tmpDir, 'link');
    fs.mkdirSync(realDir, { recursive: true });
    fs.mkdirSync(linkDir, { recursive: true });

    const realTarget = path.join(realDir, 'workbench.esm.html');
    const symlinkTarget = path.join(linkDir, 'workbench.esm.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(realTarget, CLEAN_HTML, 'utf8');
    fs.symlinkSync(realTarget, symlinkTarget);

    const prevStateEnv = process.env.TERIRI_STYLE_STATE_FILE;
    process.env.TERIRI_STYLE_STATE_FILE = stateFilePath;

    const extPath = path.join(tmpDir, 'vscode', 'extensions', 'teriri-1.0.0');
    runtime.appRoot = tmpDir;
    runtime.focused = true;
    runtime.configValues = {
      enabled: true,
      autoApplyOnConfigChange: true,
      reloadStrategy: 'none',
      workbenchHtmlPath: symlinkTarget,
    };

    const ctx = createMockContext(extPath);
    try {
      await applyCssToFile(symlinkTarget, '.symlink-inspect {}', {
        stateFilePath,
        ownerId: path.dirname(extPath),
      });
      // 确认备份落在真实目录而非软链目录
      assert.equal(fs.existsSync(getBackupPath(fs.realpathSync(realTarget))), true);
      assert.equal(fs.existsSync(getBackupPath(symlinkTarget)), false);

      const service = new StyleService(ctx);
      try {
        const snapshot = service.inspectInjectionStatus();
        assert.equal(snapshot.resolved, true);
        assert.equal(snapshot.isPatched, true);
        assert.equal(snapshot.hasBackup, true);
      } finally {
        service.dispose();
      }

      // 模拟升级覆写后调用 extension.ts 的 activate()：必须同步注册 onDidChangeWindowState 并异步触发自检
      fs.writeFileSync(realTarget, CLEAN_HTML, 'utf8');
      runtime.infoMessages = [];
      runtime.nextInfoChoice = BUTTON_LABELS.ignore;
      const activateCtx = createMockContext(extPath);
      activate(activateCtx);

      try {
        assert.equal(runtime.windowStateListeners.length, 1);
        // 异步调度，activate 返回后等待事件循环即可触发提示
        await sleep(50);
        assert.ok(
          runtime.infoMessages.some((item) =>
            item.message.includes('更新后原有样式注入已被覆盖'),
          ),
        );
      } finally {
        for (const sub of activateCtx.subscriptions) {
          sub.dispose();
        }
      }
    } finally {
      if (prevStateEnv === undefined) {
        delete process.env.TERIRI_STYLE_STATE_FILE;
      } else {
        process.env.TERIRI_STYLE_STATE_FILE = prevStateEnv;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
