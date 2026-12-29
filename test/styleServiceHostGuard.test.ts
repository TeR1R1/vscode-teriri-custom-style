import { after, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import Module = require('module');
import * as os from 'os';
import * as path from 'path';
import { InjectorError } from '../src/injector/errors';
import { isHtmlPatched } from '../src/injector/htmlPatcher';
import { buildDiagnosticsMenuItems, buildMainMenuItems } from '../src/ui/controlPanelModel';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import type * as vscodeTypes from 'vscode';

const CLEAN_HTML = '<!DOCTYPE html><html><head><title>Code</title></head><body></body></html>\n';

interface MockVscodeState {
  uiKind: number;
  appRoot: string;
  focused: boolean;
  configValues: Record<string, unknown>;
  warningMessages: string[];
  errorMessages: string[];
  infoMessages: string[];
  statusBarText: string;
}

const mockState: MockVscodeState = {
  uiKind: 1, // Desktop
  appRoot: '',
  focused: true,
  configValues: {},
  warningMessages: [],
  errorMessages: [],
  infoMessages: [],
  statusBarText: '',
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
      return mockState.uiKind;
    },
    get appRoot(): string {
      return mockState.appRoot;
    },
  },
  workspace: {
    getConfiguration: () => ({
      get: <T>(key: string): T | undefined =>
        mockState.configValues[key] as T | undefined,
      update: async (key: string, value: unknown): Promise<void> => {
        if (value === undefined) {
          delete mockState.configValues[key];
        } else {
          mockState.configValues[key] = value;
        }
      },
    }),
  },
  window: {
    get state(): { focused: boolean } {
      return { focused: mockState.focused };
    },
    activeColorTheme: {
      kind: 2,
    },
    createStatusBarItem: () => ({
      name: '',
      command: '',
      tooltip: undefined as unknown,
      backgroundColor: undefined as unknown,
      get text(): string {
        return mockState.statusBarText;
      },
      set text(val: string) {
        mockState.statusBarText = val;
      },
      show: () => undefined,
      hide: () => undefined,
      dispose: () => undefined,
    }),
    showWarningMessage: async (message: string): Promise<undefined> => {
      mockState.warningMessages.push(message);
      return undefined;
    },
    showErrorMessage: async (message: string): Promise<undefined> => {
      mockState.errorMessages.push(message);
      return undefined;
    },
    showInformationMessage: async (message: string): Promise<undefined> => {
      mockState.infoMessages.push(message);
      return undefined;
    },
  },
  commands: {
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

// 在安装 vscode mock 后再加载 StyleService
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { StyleService } = require('../src/services/styleService') as typeof import('../src/services/styleService');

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

function createConfigEvent(changedKeys: string[]): vscodeTypes.ConfigurationChangeEvent {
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('宿主守卫（package.json extensionKind & Web 宿主拦截）与自动同步防抖取消', () => {
  it('package.json 应声明 extensionKind 为 ["ui"] 以确保远程开发始终于本地 UI 宿主运行', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const pkg = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
    ) as { extensionKind?: string[] };
    assert.deepEqual(pkg.extensionKind, ['ui']);
  });

  it('在浏览器 Web 宿主下，inspectInjectionStatus、applyCurrentStyle、disableAndRestore 与控制面板均应返回不支持 Web 宿主且不触发本地路径探测', async () => {
    mockState.uiKind = vscodeMock.UIKind.Web;
    mockState.appRoot = '/nonexistent/web/app-root';
    mockState.focused = true;
    mockState.configValues = {
      enabled: true,
      autoApplyOnConfigChange: true,
      workbenchHtmlPath: '/nonexistent/custom/workbench.html',
      customCssPath: '/nonexistent/custom.css',
      'ui.showStatusBar': true,
    };
    mockState.warningMessages = [];
    mockState.errorMessages = [];

    const service = new StyleService(
      createMockContext('/virtual/web/extensions/teriri-1.0.0'),
    );

    try {
      assert.equal(service.isWebHost(), true);

      const snapshot = service.inspectInjectionStatus();
      assert.equal(snapshot.resolved, false);
      assert.equal(snapshot.isPatched, false);
      assert.equal(snapshot.hasBackup, false);
      assert.equal(snapshot.unsupportedHost, true);
      assert.match(snapshot.errorMessage ?? '', /Web 宿主/);
      assert.equal(mockState.statusBarText, '$(globe) Teriri 样式 · 不支持 Web 宿主');

      // 控制面板主菜单与诊断子菜单均应展示不支持 Web 宿主，而非误报路径异常
      const mainItems = buildMainMenuItems({
        config: DEFAULT_CONFIG,
        snapshot,
        pendingReload: false,
      });
      assert.ok(mainItems.some((item) => item.label.includes('不支持 Web 宿主')));
      assert.equal(mainItems.some((item) => item.label.includes('路径异常')), false);

      const diagItems = buildDiagnosticsMenuItems({
        config: DEFAULT_CONFIG,
        snapshot,
        pendingReload: false,
      });
      assert.ok(diagItems.some((item) => item.label.includes('不支持 Web 宿主')));
      assert.equal(diagItems.some((item) => item.label.includes('路径异常')), false);

      await assert.rejects(
        () => service.applyCurrentStyle({ forceEnableSetting: true }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'UNSUPPORTED_HOST');
          return true;
        },
      );

      await assert.rejects(
        () => service.disableAndRestore({ updateEnabledSetting: true }),
        (err: unknown) => {
          assert.ok(err instanceof InjectorError);
          assert.equal(err.code, 'UNSUPPORTED_HOST');
          return true;
        },
      );

      // reportError 对 UNSUPPORTED_HOST 应走 warning 而非带“打开扩展设置”的 error
      await service.reportError(
        new InjectorError('UNSUPPORTED_HOST', 'Web 宿主不支持', '请使用桌面版'),
        '启用',
      );
      assert.equal(mockState.warningMessages.length, 1);
      assert.equal(mockState.errorMessages.length, 0);
    } finally {
      service.dispose();
      mockState.uiKind = vscodeMock.UIKind.Desktop;
    }
  });

  it('在防抖窗口内关闭 autoApplyOnConfigChange 时应立即取消已排队任务，不再写入 workbench.html', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teriri-debounce-cancel-'));
    const htmlPath = path.join(tmpDir, 'workbench.html');
    const stateFilePath = path.join(tmpDir, 'state.json');
    fs.writeFileSync(htmlPath, CLEAN_HTML, 'utf8');

    const prevStateEnv = process.env.TERIRI_STYLE_STATE_FILE;
    process.env.TERIRI_STYLE_STATE_FILE = stateFilePath;

    mockState.uiKind = vscodeMock.UIKind.Desktop;
    mockState.appRoot = tmpDir;
    mockState.focused = true;
    mockState.configValues = {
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
      // 1. 先触发一次样式配置变更，排队 600ms 防抖任务
      mockState.configValues['visual.blur'] = 20;
      service.handleConfigurationChange(
        createConfigEvent(['teririStyle.visual.blur']),
      );

      // 2. 在防抖窗口内关闭 autoApplyOnConfigChange，应立即取消已排队定时器
      mockState.configValues.autoApplyOnConfigChange = false;
      service.handleConfigurationChange(
        createConfigEvent(['teririStyle.autoApplyOnConfigChange']),
      );

      // 等待超过 600ms 防抖延迟，目标文件应始终保持未注入纯净状态
      await sleep(750);
      assert.equal(isHtmlPatched(fs.readFileSync(htmlPath, 'utf8')), false);
      assert.equal(fs.readFileSync(htmlPath, 'utf8'), CLEAN_HTML);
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
});
