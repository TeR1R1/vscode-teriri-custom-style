import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/defaults';
import {
  ConfigChangeChecker,
  DebouncedTaskRunner,
  hasStyleAffectingConfigChange,
  shouldTriggerAutoApply,
} from '../src/config/autoSync';
import { buildStatusBarViewModel } from '../src/ui/statusBarModel';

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

  it('buildStatusBarViewModel 应正确反映已启用、已禁用、待重载与显隐状态', () => {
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
    assert.match(enabledVm.text, /已启用/);
    assert.ok(enabledVm.tooltipLines.some((line) => line.includes('10 / 11')));
    assert.ok(enabledVm.tooltipLines.some((line) => line.includes('已注入（workbench.esm.html）')));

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
    assert.match(pendingVm.text, /待重载/);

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
    assert.match(disabledHiddenVm.text, /已禁用/);
  });
});
