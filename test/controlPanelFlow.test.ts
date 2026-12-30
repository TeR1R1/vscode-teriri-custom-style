import { after, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('module');
import { DEFAULT_CONFIG } from '../src/config/defaults';
import { StyleService } from '../src/services/styleService';
import { COMMAND_OPERATION_NAMES, UNSUPPORTED_WEB_HOST_MESSAGE } from '../src/ui/copy';
import {
  CustomCssStatusSnapshot,
  InjectionStatusSnapshot,
  TeririStyleConfig,
} from '../src/types';

type QuickPickAction =
  | { readonly kind: 'selectByActionId'; readonly actionId: string }
  | { readonly kind: 'selectByCursorStyle'; readonly style: string }
  | { readonly kind: 'cancel' };

type InputBoxAction =
  | { readonly kind: 'accept'; readonly value: string }
  | { readonly kind: 'back' }
  | { readonly kind: 'cancel' };

interface MockFlowState {
  quickPickQueue: QuickPickAction[];
  inputBoxQueue: InputBoxAction[];
  warningChoice: string | undefined;
  warningMessages: string[];
  openDialogCalls: number;
  saveDialogCalls: number;
  openTextDocumentCalls: number;
}

const mockFlowState: MockFlowState = {
  quickPickQueue: [],
  inputBoxQueue: [],
  warningChoice: undefined,
  warningMessages: [],
  openDialogCalls: 0,
  saveDialogCalls: 0,
  openTextDocumentCalls: 0,
};

const BACK_BUTTON = { tooltip: '返回' };

const vscodeMock = {
  QuickInputButtons: {
    Back: BACK_BUTTON,
  },
  QuickPickItemKind: {
    Separator: -1,
  },
  Uri: {
    file: (fsPath: string) => ({ fsPath }),
  },
  workspace: {
    openTextDocument: async () => {
      mockFlowState.openTextDocumentCalls += 1;
      return {};
    },
  },
  window: {
    createQuickPick: () => {
      let acceptHandler: (() => void) | undefined;
      let hideHandler: (() => void) | undefined;
      const qp = {
        title: undefined as string | undefined,
        placeholder: undefined as string | undefined,
        items: [] as Array<{
          label: string;
          actionId?: string;
          action?: { type: string; style?: string };
        }>,
        activeItems: [] as unknown[],
        selectedItems: [] as unknown[],
        canSelectMany: false,
        matchOnDescription: false,
        matchOnDetail: false,
        buttons: [] as unknown[],
        show: () => {
          const next = mockFlowState.quickPickQueue.shift();
          queueMicrotask(() => {
            if (!next || next.kind === 'cancel') {
              hideHandler?.();
              return;
            }
            if (next.kind === 'selectByActionId') {
              const found = qp.items.find((i) => i.actionId === next.actionId);
              if (found) {
                qp.selectedItems = [found];
                acceptHandler?.();
                return;
              }
            } else if (next.kind === 'selectByCursorStyle') {
              const found = qp.items.find(
                (i) =>
                  i.action?.type === 'selectStyle' &&
                  i.action.style === next.style,
              );
              if (found) {
                qp.selectedItems = [found];
                acceptHandler?.();
                return;
              }
            }
            hideHandler?.();
          });
        },
        hide: () => {
          hideHandler?.();
        },
        dispose: () => undefined,
        onDidAccept: (listener: () => void) => {
          acceptHandler = listener;
          return { dispose: () => undefined };
        },
        onDidTriggerButton: () => ({ dispose: () => undefined }),
        onDidHide: (listener: () => void) => {
          hideHandler = listener;
          return { dispose: () => undefined };
        },
      };
      return qp;
    },
    createInputBox: () => {
      let changeHandler: ((val: string) => void) | undefined;
      let acceptHandler: (() => void) | undefined;
      let buttonHandler: ((btn: unknown) => void) | undefined;
      let hideHandler: (() => void) | undefined;
      const ib = {
        title: undefined as string | undefined,
        prompt: undefined as string | undefined,
        value: '',
        placeholder: undefined as string | undefined,
        validationMessage: undefined as string | undefined,
        buttons: [] as unknown[],
        show: () => {
          const next = mockFlowState.inputBoxQueue.shift();
          queueMicrotask(() => {
            if (!next || next.kind === 'cancel') {
              hideHandler?.();
              return;
            }
            if (next.kind === 'back') {
              buttonHandler?.(BACK_BUTTON);
              return;
            }
            ib.value = next.value;
            changeHandler?.(next.value);
            acceptHandler?.();
          });
        },
        hide: () => {
          hideHandler?.();
        },
        dispose: () => undefined,
        onDidChangeValue: (listener: (val: string) => void) => {
          changeHandler = listener;
          return { dispose: () => undefined };
        },
        onDidAccept: (listener: () => void) => {
          acceptHandler = listener;
          return { dispose: () => undefined };
        },
        onDidTriggerButton: (listener: (btn: unknown) => void) => {
          buttonHandler = listener;
          return { dispose: () => undefined };
        },
        onDidHide: (listener: () => void) => {
          hideHandler = listener;
          return { dispose: () => undefined };
        },
      };
      return ib;
    },
    showWarningMessage: async (message: string) => {
      mockFlowState.warningMessages.push(message);
      return mockFlowState.warningChoice;
    },
    showInformationMessage: async () => undefined,
    showOpenDialog: async () => {
      mockFlowState.openDialogCalls += 1;
      return undefined;
    },
    showSaveDialog: async () => {
      mockFlowState.saveDialogCalls += 1;
      return undefined;
    },
    showTextDocument: async () => undefined,
  },
};

type ModuleLoadFn = (
  request: string,
  parent: NodeModule | undefined,
  isMain: boolean,
) => unknown;

const moduleWithInternalLoad = Module as unknown as { _load: ModuleLoadFn };
const originalLoad = moduleWithInternalLoad._load;
moduleWithInternalLoad._load = function patchedLoad(
  request: string,
  parent: NodeModule | undefined,
  isMain: boolean,
): unknown {
  if (request === 'vscode') {
    return vscodeMock;
  }
  return originalLoad.call(this, request, parent, isMain);
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const controlPanelModule = require('../src/ui/controlPanel') as {
  openControlPanel: (service: StyleService) => Promise<void>;
  resetConfigFlow: (
    service: StyleService,
    options?: { allowBack?: boolean },
  ) => Promise<'back' | 'done' | 'cancelled'>;
  selectCursorStyleFlow: (
    service: StyleService,
    options?: { allowBack?: boolean },
  ) => Promise<'back' | 'done' | 'cancelled'>;
  manageCustomCssFlow: (
    service: StyleService,
    options?: { allowBack?: boolean },
  ) => Promise<'back' | 'done' | 'cancelled'>;
};

after(() => {
  moduleWithInternalLoad._load = originalLoad;
});

function createFakeService(overrides: {
  config?: TeririStyleConfig;
  webHost?: boolean;
  reapplyError?: Error;
  resetError?: Error;
}): {
  service: StyleService;
  reportedErrors: Array<{ error: unknown; operationName: string }>;
  batchUpdates: Array<Record<string, unknown>>;
  resetCalls: number;
} {
  const reportedErrors: Array<{ error: unknown; operationName: string }> = [];
  const batchUpdates: Array<Record<string, unknown>> = [];
  let resetCalls = 0;

  const config = overrides.config ?? DEFAULT_CONFIG;
  const snapshot: InjectionStatusSnapshot = {
    resolved: true,
    targetPath: '/app/workbench.html',
    source: 'appRoot',
    isPatched: true,
    hasBackup: true,
  };
  const customCssSnapshot: CustomCssStatusSnapshot = {
    configured: false,
    pathValid: true,
    readable: false,
    watcherStatus: 'idle',
    retryCount: 0,
  };

  const fake = {
    readConfig: () => config,
    inspectInjectionStatus: () => snapshot,
    inspectCustomCssStatus: () => customCssSnapshot,
    isPendingReload: () => false,
    isWebHost: () => overrides.webHost ?? false,
    applyCurrentStyle: async () => {
      if (overrides.reapplyError) {
        throw overrides.reapplyError;
      }
      return 'updated';
    },
    resetAllSettings: async () => {
      resetCalls += 1;
      if (overrides.resetError) {
        throw overrides.resetError;
      }
    },
    updateSettingsBatch: async (updates: Record<string, unknown>) => {
      batchUpdates.push(updates);
    },
    reportError: async (error: unknown, operationName: string) => {
      reportedErrors.push({ error, operationName });
    },
  };

  return {
    service: fake as unknown as StyleService,
    reportedErrors,
    batchUpdates,
    get resetCalls() {
      return resetCalls;
    },
  };
}

describe('控制面板运行时交互闭环（ui/controlPanel）', () => {
  it('openControlPanel 应对子操作抛错精确归因 operationName，不再误报“打开快捷控制面板”', async () => {
    // 1. 终结动作 reapply 失败 -> 上报“重新应用样式”并退出
    const reapplyErr = new Error('EACCES');
    const reapplyHarness = createFakeService({ reapplyError: reapplyErr });
    mockFlowState.quickPickQueue = [
      { kind: 'selectByActionId', actionId: 'reapply' },
    ];
    await controlPanelModule.openControlPanel(reapplyHarness.service);
    assert.equal(reapplyHarness.reportedErrors.length, 1);
    assert.equal(
      reapplyHarness.reportedErrors[0].operationName,
      COMMAND_OPERATION_NAMES.reapply,
    );

    // 2. 交互子流程 resetConfig 失败 -> 上报“恢复默认配置”，随后回流主菜单并由取消安全退出
    const resetErr = new Error('reset failed');
    const resetHarness = createFakeService({ resetError: resetErr });
    mockFlowState.warningChoice = '确认恢复默认';
    mockFlowState.quickPickQueue = [
      { kind: 'selectByActionId', actionId: 'resetConfig' },
      { kind: 'cancel' },
    ];
    await controlPanelModule.openControlPanel(resetHarness.service);
    assert.equal(resetHarness.reportedErrors.length, 1);
    assert.equal(
      resetHarness.reportedErrors[0].operationName,
      COMMAND_OPERATION_NAMES.resetConfig,
    );
  });

  it('selectCursorStyleFlow 切换单色光标应先收集颜色再单次原子批写，中途 Esc 取消不写入', async () => {
    const rainbowConfig: TeririStyleConfig = {
      ...DEFAULT_CONFIG,
      cursor: { ...DEFAULT_CONFIG.cursor, style: 'rainbow', color: '#00e5ff' },
    };

    // 1. 确认新颜色 -> 仅触发 1 次 updateSettingsBatch 且合并写入 style 与 color
    const acceptHarness = createFakeService({ config: rainbowConfig });
    mockFlowState.quickPickQueue = [
      { kind: 'selectByCursorStyle', style: 'solid' },
    ];
    mockFlowState.inputBoxQueue = [{ kind: 'accept', value: '#ff00aa' }];
    const acceptOutcome = await controlPanelModule.selectCursorStyleFlow(
      acceptHarness.service,
      { allowBack: false },
    );
    assert.equal(acceptOutcome, 'done');
    assert.deepEqual(acceptHarness.batchUpdates, [
      { 'cursor.style': 'solid', 'cursor.color': '#ff00aa' },
    ]);

    // 2. Esc 取消颜色输入 -> 0 次写入并返回 cancelled
    const cancelHarness = createFakeService({ config: rainbowConfig });
    mockFlowState.quickPickQueue = [
      { kind: 'selectByCursorStyle', style: 'solid' },
    ];
    mockFlowState.inputBoxQueue = [{ kind: 'cancel' }];
    const cancelOutcome = await controlPanelModule.selectCursorStyleFlow(
      cancelHarness.service,
      { allowBack: true },
    );
    assert.equal(cancelOutcome, 'cancelled');
    assert.equal(cancelHarness.batchUpdates.length, 0);

    // 3. 点击返回按钮跳过改色 -> 仅触发 1 次写入且只更新 cursor.style
    const backHarness = createFakeService({ config: rainbowConfig });
    mockFlowState.quickPickQueue = [
      { kind: 'selectByCursorStyle', style: 'solid' },
    ];
    mockFlowState.inputBoxQueue = [{ kind: 'back' }];
    const backOutcome = await controlPanelModule.selectCursorStyleFlow(
      backHarness.service,
      { allowBack: false },
    );
    assert.equal(backOutcome, 'done');
    assert.deepEqual(backHarness.batchUpdates, [{ 'cursor.style': 'solid' }]);
  });

  it('resetConfigFlow 取消时应按 allowBack 返回 back 或 cancelled，确认时执行重置', async () => {
    const harness = createFakeService({});

    mockFlowState.warningChoice = undefined;
    assert.equal(
      await controlPanelModule.resetConfigFlow(harness.service, {
        allowBack: true,
      }),
      'back',
    );
    assert.equal(
      await controlPanelModule.resetConfigFlow(harness.service),
      'cancelled',
    );
    assert.equal(harness.resetCalls, 0);

    mockFlowState.warningChoice = '确认恢复默认';
    assert.equal(
      await controlPanelModule.resetConfigFlow(harness.service, {
        allowBack: true,
      }),
      'done',
    );
    assert.equal(harness.resetCalls, 1);
  });

  it('manageCustomCssFlow 在浏览器 Web 宿主下应立即拦截并输出中文降级警告', async () => {
    mockFlowState.warningMessages = [];
    mockFlowState.openDialogCalls = 0;
    mockFlowState.saveDialogCalls = 0;
    mockFlowState.openTextDocumentCalls = 0;

    const webHarness = createFakeService({ webHost: true });
    const outcome = await controlPanelModule.manageCustomCssFlow(
      webHarness.service,
      { allowBack: true },
    );
    assert.equal(outcome, 'back');
    assert.equal(mockFlowState.openDialogCalls, 0);
    assert.equal(mockFlowState.saveDialogCalls, 0);
    assert.equal(mockFlowState.openTextDocumentCalls, 0);
    assert.equal(mockFlowState.warningMessages.length, 1);
    assert.ok(
      mockFlowState.warningMessages[0].includes(UNSUPPORTED_WEB_HOST_MESSAGE),
    );
  });
});
