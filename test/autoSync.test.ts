import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import {
  ConfigChangeChecker,
  DebouncedTaskRunner,
  evaluateAutoApplyDecision,
  evaluateCustomCssSyncDecision,
  hasStyleAffectingConfigChange,
  shouldTriggerAutoApply,
  shouldTriggerCustomCssSync,
} from '../src/config/autoSync';
import {
  RELOAD_LATER_BUTTON,
  RELOAD_NOW_BUTTON,
  ReloadStrategyDispatcher,
} from '../src/services/reloadStrategy';
import { BUTTON_LABELS } from '../src/ui/copy';
import {
  buildStatusBarViewModel,
  getStatusBarBackgroundToken,
} from '../src/ui/statusBarModel';

function createMockEvent(changedSections: string[]): ConfigChangeChecker {
  return {
    affectsConfiguration(section: string): boolean {
      return changedSections.some(
        (changed) =>
          changed === section ||
          changed.startsWith(`${section}.`) ||
          section.startsWith(`${changed}.`),
      );
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('配置变更防抖联动与状态栏视图模型（config/autoSync & ui/statusBarModel）', () => {
  it('连续多次 schedule 应防抖合并为单次执行', async () => {
    let runCount = 0;
    const runner = new DebouncedTaskRunner(() => {
      runCount += 1;
    }, 30);

    runner.schedule();
    runner.schedule();
    runner.schedule();
    assert.equal(runner.hasPendingTimer, true);

    await sleep(65);
    assert.equal(runCount, 1);
    assert.equal(runner.hasPendingTimer, false);
    runner.dispose();
  });

  it('runSuppressed 窗口内的 schedule 调用应被完全抑制，且支持嵌套调用', async () => {
    let runCount = 0;
    const runner = new DebouncedTaskRunner(() => {
      runCount += 1;
    }, 20);

    // 预先排队一个定时器，进入抑制窗口后应被取消
    runner.schedule();

    await runner.runSuppressed(async () => {
      assert.equal(runner.isSuppressed, true);
      assert.equal(runner.schedule(), false);
      await runner.runSuppressed(async () => {
        assert.equal(runner.isSuppressed, true);
        assert.equal(runner.schedule(), false);
      });
      // 内层结束后仍处于外层抑制中
      assert.equal(runner.isSuppressed, true);
      assert.equal(runner.schedule(), false);
    });

    assert.equal(runner.isSuppressed, false);
    await sleep(50);
    assert.equal(runCount, 0);

    // 抑制窗口结束后恢复正常防抖调度
    assert.equal(runner.schedule(), true);
    await sleep(50);
    assert.equal(runCount, 1);
    runner.dispose();
  });

  it('纯 UI / 重载策略配置变更不应触发样式重新注入', () => {
    const uiOnlyEvent = createMockEvent([
      'teririStyle.ui.showStatusBar',
      'teririStyle.reloadStrategy',
    ]);
    assert.equal(hasStyleAffectingConfigChange(uiOnlyEvent), false);
    assert.equal(
      shouldTriggerAutoApply({
        event: uiOnlyEvent,
        config: DEFAULT_CONFIG,
        previousEnabled: true,
      }),
      'none',
    );
  });

  it('autoApplyOnConfigChange 关闭时不应自动触发应用或还原', () => {
    const styleEvent = createMockEvent(['teririStyle.visual.blur']);
    assert.equal(
      shouldTriggerAutoApply({
        event: styleEvent,
        config: { ...DEFAULT_CONFIG, autoApplyOnConfigChange: false },
        previousEnabled: true,
      }),
      'none',
    );
  });

  it('enabled 开启时修改样式应返回 apply；刚关闭时应返回 restore；持续关闭时返回 none', () => {
    const blurEvent = createMockEvent(['teririStyle.visual.blur']);
    assert.equal(
      shouldTriggerAutoApply({
        event: blurEvent,
        config: { ...DEFAULT_CONFIG, enabled: true },
        previousEnabled: true,
      }),
      'apply',
    );

    const sidebarEmojiEvent = createMockEvent(['teririStyle.sidebar.showEmojiIndicator']);
    assert.equal(hasStyleAffectingConfigChange(sidebarEmojiEvent), true);
    assert.equal(
      shouldTriggerAutoApply({
        event: sidebarEmojiEvent,
        config: { ...DEFAULT_CONFIG, enabled: true },
        previousEnabled: true,
      }),
      'apply',
    );

    const disableEvent = createMockEvent(['teririStyle.enabled']);
    assert.equal(
      shouldTriggerAutoApply({
        event: disableEvent,
        config: { ...DEFAULT_CONFIG, enabled: false },
        previousEnabled: true,
      }),
      'restore',
    );

    assert.equal(
      shouldTriggerAutoApply({
        event: blurEvent,
        config: { ...DEFAULT_CONFIG, enabled: false },
        previousEnabled: false,
      }),
      'none',
    );
  });

  it('非聚焦窗口（isWindowFocused: false）触发配置变更时应返回 none，避免多窗口重复写盘', () => {
    const blurEvent = createMockEvent(['teririStyle.visual.blur']);
    assert.equal(
      shouldTriggerAutoApply({
        event: blurEvent,
        config: { ...DEFAULT_CONFIG, enabled: true },
        previousEnabled: true,
        isWindowFocused: false,
      }),
      'none',
    );

    const disableEvent = createMockEvent(['teririStyle.enabled']);
    assert.equal(
      shouldTriggerAutoApply({
        event: disableEvent,
        config: { ...DEFAULT_CONFIG, enabled: false },
        previousEnabled: true,
        isWindowFocused: false,
      }),
      'none',
    );
  });

  it('外部自定义 CSS 变更守卫在窗口未聚焦时应返回 false，仅聚焦且配置有效时返回 true', () => {
    const configWithCss = {
      ...DEFAULT_CONFIG,
      enabled: true,
      autoApplyOnConfigChange: true,
      customCssPath: '/tmp/custom.css',
    };

    assert.equal(
      shouldTriggerCustomCssSync({
        config: configWithCss,
        isWindowFocused: false,
      }),
      false,
    );
    assert.equal(
      shouldTriggerCustomCssSync({
        config: configWithCss,
        isWindowFocused: true,
      }),
      true,
    );
    assert.equal(
      shouldTriggerCustomCssSync({
        config: { ...configWithCss, enabled: false },
        isWindowFocused: true,
      }),
      false,
    );
    assert.equal(
      shouldTriggerCustomCssSync({
        config: { ...configWithCss, autoApplyOnConfigChange: false },
        isWindowFocused: true,
      }),
      false,
    );
    assert.equal(
      shouldTriggerCustomCssSync({
        config: { ...configWithCss, customCssPath: '   ' },
        isWindowFocused: true,
      }),
      false,
    );
  });

  it('evaluateAutoApplyDecision 与 evaluateCustomCssSyncDecision 应准确区分失焦暂缓（deferUntilFocus）与无需同步（none）', () => {
    const blurEvent = createMockEvent(['teririStyle.visual.blur']);
    const disableEvent = createMockEvent(['teririStyle.enabled']);
    const uiOnlyEvent = createMockEvent(['teririStyle.reloadStrategy']);

    assert.deepEqual(
      evaluateAutoApplyDecision({
        event: blurEvent,
        config: { ...DEFAULT_CONFIG, enabled: true },
        previousEnabled: true,
        isWindowFocused: false,
      }),
      { kind: 'deferUntilFocus', action: 'apply' },
    );

    assert.deepEqual(
      evaluateAutoApplyDecision({
        event: disableEvent,
        config: { ...DEFAULT_CONFIG, enabled: false },
        previousEnabled: true,
        isWindowFocused: false,
      }),
      { kind: 'deferUntilFocus', action: 'restore' },
    );

    assert.deepEqual(
      evaluateAutoApplyDecision({
        event: blurEvent,
        config: { ...DEFAULT_CONFIG, enabled: true },
        previousEnabled: true,
        isWindowFocused: true,
      }),
      { kind: 'run', action: 'apply' },
    );

    assert.deepEqual(
      evaluateAutoApplyDecision({
        event: uiOnlyEvent,
        config: { ...DEFAULT_CONFIG, enabled: true },
        previousEnabled: true,
        isWindowFocused: false,
      }),
      { kind: 'none' },
    );

    assert.deepEqual(
      evaluateAutoApplyDecision({
        event: blurEvent,
        config: {
          ...DEFAULT_CONFIG,
          enabled: true,
          autoApplyOnConfigChange: false,
        },
        previousEnabled: true,
        isWindowFocused: false,
      }),
      { kind: 'none' },
    );

    const configWithCss = {
      ...DEFAULT_CONFIG,
      enabled: true,
      autoApplyOnConfigChange: true,
      customCssPath: '/tmp/custom.css',
    };

    assert.equal(
      evaluateCustomCssSyncDecision({
        config: configWithCss,
        isWindowFocused: false,
      }),
      'deferUntilFocus',
    );
    assert.equal(
      evaluateCustomCssSyncDecision({
        config: configWithCss,
        isWindowFocused: true,
      }),
      'run',
    );
    assert.equal(
      evaluateCustomCssSyncDecision({
        config: { ...configWithCss, enabled: false },
        isWindowFocused: false,
      }),
      'none',
    );
    assert.equal(
      evaluateCustomCssSyncDecision({
        config: { ...configWithCss, customCssPath: '' },
        isWindowFocused: false,
      }),
      'none',
    );
  });

  it('buildStatusBarViewModel 应正确反映已启用、未注入、路径异常、已禁用、待重载、背景色与显隐状态', () => {
    const enabledVm = buildStatusBarViewModel({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: true,
        targetPath: '/app/workbench.esm.html',
        source: 'appRoot',
        isPatched: true,
        hasBackup: true,
      },
      pendingReload: false,
    });
    assert.equal(enabledVm.visible, true);
    assert.equal(enabledVm.state, 'enabled');
    assert.equal(enabledVm.text, '$(sparkle) Teriri 样式 · 已启用');
    assert.equal(getStatusBarBackgroundToken(enabledVm.state), undefined);
    assert.ok(enabledVm.tooltipLines.some((line) => line.includes('14/15')));
    assert.ok(enabledVm.tooltipLines.some((line) => line.includes('已注入（workbench.esm.html）')));
    assert.ok(enabledVm.tooltipLines.some((line) => line.includes('配置自动联动：已启用')));

    const notInjectedResolvedVm = buildStatusBarViewModel({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: true,
        targetPath: '/app/workbench.esm.html',
        source: 'appRoot',
        isPatched: false,
        hasBackup: false,
      },
      pendingReload: false,
    });
    assert.equal(notInjectedResolvedVm.visible, true);
    assert.equal(notInjectedResolvedVm.state, 'notInjected');
    assert.equal(notInjectedResolvedVm.text, '$(warning) Teriri 样式 · 未注入');
    assert.equal(
      getStatusBarBackgroundToken(notInjectedResolvedVm.state),
      'statusBarItem.warningBackground',
    );
    assert.ok(
      notInjectedResolvedVm.tooltipLines.some((line) => line.includes('未注入')),
    );

    const pathErrorVm = buildStatusBarViewModel({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        errorMessage: '未找到目标文件',
      },
      pendingReload: false,
    });
    assert.equal(pathErrorVm.state, 'error');
    assert.equal(pathErrorVm.text, '$(error) Teriri 样式 · 路径异常');
    assert.equal(
      getStatusBarBackgroundToken(pathErrorVm.state),
      'statusBarItem.errorBackground',
    );
    assert.ok(
      pathErrorVm.tooltipLines.some((line) =>
        line.includes('未探测到 workbench.html'),
      ),
    );

    const pendingVm = buildStatusBarViewModel({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: true,
        targetPath: '/app/workbench.html',
        source: 'appRoot',
        isPatched: true,
        hasBackup: true,
      },
      pendingReload: true,
    });
    assert.equal(pendingVm.state, 'pendingReload');
    assert.equal(pendingVm.text, '$(refresh) Teriri 样式 · 待重载');
    assert.equal(
      getStatusBarBackgroundToken(pendingVm.state),
      'statusBarItem.warningBackground',
    );

    const disabledHiddenVm = buildStatusBarViewModel({
      config: {
        ...DEFAULT_CONFIG,
        enabled: false,
        ui: { showStatusBar: false },
      },
      snapshot: {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        errorMessage: '未找到',
      },
      pendingReload: false,
    });
    assert.equal(disabledHiddenVm.visible, false);
    assert.equal(disabledHiddenVm.state, 'disabled');
    assert.equal(disabledHiddenVm.text, '$(circle-slash) Teriri 样式 · 已禁用');
    assert.equal(getStatusBarBackgroundToken(disabledHiddenVm.state), undefined);

    const webHostVm = buildStatusBarViewModel({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        unsupportedHost: true,
        errorMessage: '当前运行于浏览器 Web 宿主，仅支持本地桌面版编辑器注入样式。',
      },
      pendingReload: false,
    });
    assert.equal(webHostVm.visible, true);
    assert.equal(webHostVm.state, 'unsupportedHost');
    assert.equal(webHostVm.text, '$(globe) Teriri 样式 · 不支持 Web 宿主');
    assert.equal(
      getStatusBarBackgroundToken(webHostVm.state),
      'statusBarItem.warningBackground',
    );
    assert.ok(
      webHostVm.tooltipLines.some((line) => line.includes('不支持 Web 宿主')),
    );
    assert.equal(
      webHostVm.tooltipLines.some((line) => line.includes('未探测到 workbench.html')),
      false,
    );

    // 路径异常叠加 pendingReload 时必须优先展示红色 error 态，避免被黄色待重载掩盖
    const pathErrorPendingVm = buildStatusBarViewModel({
      config: DEFAULT_CONFIG,
      snapshot: {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        errorMessage: '未找到目标文件',
      },
      pendingReload: true,
    });
    assert.equal(pathErrorPendingVm.state, 'error');
    assert.equal(pathErrorPendingVm.text, '$(error) Teriri 样式 · 路径异常');
    assert.equal(
      getStatusBarBackgroundToken(pathErrorPendingVm.state),
      'statusBarItem.errorBackground',
    );

    // 启用注入后 pendingReload 提示“样式已写入”，禁用还原后 pendingReload 提示“样式已还原”
    assert.ok(
      pendingVm.tooltipLines.some((line) =>
        line.includes('待重载（样式已写入，需重载窗口生效）'),
      ),
    );

    const restoredPendingVm = buildStatusBarViewModel({
      config: { ...DEFAULT_CONFIG, enabled: false },
      snapshot: {
        resolved: true,
        targetPath: '/app/workbench.html',
        source: 'appRoot',
        isPatched: false,
        hasBackup: false,
      },
      pendingReload: true,
    });
    assert.equal(restoredPendingVm.state, 'pendingReload');
    assert.ok(
      restoredPendingVm.tooltipLines.some((line) =>
        line.includes('待重载（样式已还原，需重载窗口生效）'),
      ),
    );
    assert.equal(
      restoredPendingVm.tooltipLines.some((line) => line.includes('样式已写入')),
      false,
    );

    // 重载按钮常量与集中词典 BUTTON_LABELS 严格一致
    assert.equal(RELOAD_NOW_BUTTON, BUTTON_LABELS.reloadNow);
    assert.equal(RELOAD_LATER_BUTTON, BUTTON_LABELS.reloadLater);
  });

  it('prompt 模式下通知未决期间不得阻塞 DebouncedTaskRunner 后续配置同步，且并发同步不重复弹窗', async () => {
    const promptResolvers: Array<(choice: string | undefined) => void> = [];
    let reloadCount = 0;
    let appliedCount = 0;

    const dispatcher = new ReloadStrategyDispatcher({
      showInformationMessage: () =>
        new Promise<string | undefined>((resolve) => {
          promptResolvers.push(resolve);
        }),
      reloadWindow: async () => {
        reloadCount += 1;
      },
    });

    const runner = new DebouncedTaskRunner(async () => {
      appliedCount += 1;
      dispatcher.dispatch('prompt', `第 ${appliedCount} 次同步完成。`);
    }, 15);

    // 第一次配置变更触发同步并弹出未决的 prompt 通知
    runner.schedule();
    await sleep(40);
    assert.equal(appliedCount, 1);
    assert.equal(promptResolvers.length, 1);
    assert.equal(dispatcher.isPromptOpen, true);
    assert.equal(reloadCount, 0);

    // 通知仍未关闭期间，第二次配置变更必须立即执行完成（running 锁已释放），且不再重复堆叠第二个弹窗
    runner.schedule();
    await sleep(40);
    assert.equal(appliedCount, 2);
    assert.equal(promptResolvers.length, 1);
    assert.equal(dispatcher.isPromptOpen, true);

    // 用户点击“立即重载窗口”后触发重载，并在 finally 中复位去重状态位
    promptResolvers[0](RELOAD_NOW_BUTTON);
    await sleep(10);
    assert.equal(reloadCount, 1);
    assert.equal(dispatcher.isPromptOpen, false);

    // 状态位复位后，后续同步可再次弹出确认通知；选择“稍后手动重载”不触发重载
    runner.schedule();
    await sleep(40);
    assert.equal(appliedCount, 3);
    assert.equal(promptResolvers.length, 2);
    promptResolvers[1](RELOAD_LATER_BUTTON);
    await sleep(10);
    assert.equal(reloadCount, 1);
    assert.equal(dispatcher.isPromptOpen, false);

    runner.dispose();
  });

  it('auto 模式应非阻塞发送通知并立即触发 reloadWindow，none 模式应立即返回且不触发重载', async () => {
    let infoMessageCount = 0;
    let reloadCount = 0;
    const neverResolving = new Promise<string | undefined>(() => {
      // 模拟无按钮通知长时间未关闭
    });

    const dispatcher = new ReloadStrategyDispatcher({
      showInformationMessage: () => {
        infoMessageCount += 1;
        return neverResolving;
      },
      reloadWindow: async () => {
        reloadCount += 1;
      },
    });

    dispatcher.dispatch('auto', '已更新样式。');
    assert.equal(infoMessageCount, 1);
    assert.equal(reloadCount, 1);

    dispatcher.dispatch('none', '已更新样式。');
    assert.equal(infoMessageCount, 2);
    assert.equal(reloadCount, 1);
  });

  it('prompt 模式遇到通知或重载异常时应捕获错误并可靠复位去重状态位', async () => {
    const capturedErrors: unknown[] = [];

    const failPromptDispatcher = new ReloadStrategyDispatcher({
      showInformationMessage: () => Promise.reject(new Error('通知异常')),
      reloadWindow: async () => undefined,
      onError: (err) => capturedErrors.push(err),
    });

    failPromptDispatcher.dispatch('prompt', '测试异常。');
    await sleep(10);
    assert.equal(capturedErrors.length, 1);
    assert.equal(failPromptDispatcher.isPromptOpen, false);

    const failReloadDispatcher = new ReloadStrategyDispatcher({
      showInformationMessage: async () => RELOAD_NOW_BUTTON,
      reloadWindow: () => Promise.reject(new Error('重载命令失败')),
      onError: (err) => capturedErrors.push(err),
    });

    failReloadDispatcher.dispatch('prompt', '测试重载失败。');
    await sleep(10);
    assert.equal(capturedErrors.length, 2);
    assert.equal(failReloadDispatcher.isPromptOpen, false);
  });
});
