import { AUTO_APPLY_DEBOUNCE_MS, CONFIG_SECTION } from '../constants';
import { TeririStyleConfig } from '../types';

/** 仅影响交互行为或状态栏显示、不需要重新生成/注入 CSS 的配置键 */
export const NON_STYLE_CONFIG_KEYS: readonly string[] = [
  'reloadStrategy',
  'autoApplyOnConfigChange',
  'ui.showStatusBar',
];

/** 会影响 CSS 生成结果或目标注入文件的配置键列表 */
export const STYLE_AFFECTING_CONFIG_KEYS: readonly string[] = [
  'enabled',
  'workbenchHtmlPath',
  'modules',
  'visual',
  'motion',
  'theme',
  'cursor',
  'typography',
  'sidebar',
  'customCss',
  'customCssPath',
];

/** 抽象的配置变更检测接口（兼容 vscode.ConfigurationChangeEvent） */
export interface ConfigChangeChecker {
  affectsConfiguration(section: string): boolean;
}

/**
 * 判断一次配置变更事件是否涉及会影响样式输出或注入状态的字段。
 */
export function hasStyleAffectingConfigChange(
  event: ConfigChangeChecker,
): boolean {
  if (!event.affectsConfiguration(CONFIG_SECTION)) {
    return false;
  }
  return STYLE_AFFECTING_CONFIG_KEYS.some((key) =>
    event.affectsConfiguration(`${CONFIG_SECTION}.${key}`),
  );
}

export type AutoSyncAction = 'apply' | 'restore' | 'none';

/** 配置变更自动同步判定结果（明确区分立即执行、窗口失焦暂缓与无需同步） */
export type AutoSyncDecision =
  | { readonly kind: 'run'; readonly action: 'apply' | 'restore' }
  | { readonly kind: 'deferUntilFocus'; readonly action: 'apply' | 'restore' }
  | { readonly kind: 'none' };

/** 外部自定义 CSS 变更同步判定结果（明确区分立即执行、窗口失焦暂缓与无需同步） */
export type CustomCssSyncDecision = 'run' | 'deferUntilFocus' | 'none';

/**
 * 评估一次配置变更事件的自动同步决策：
 * - 区分“因窗口失焦暂缓（deferUntilFocus）”与“无需同步（none）”；
 * - 仅当窗口聚焦且满足条件时返回立即执行（run），避免多窗口并发写盘。
 */
export function evaluateAutoApplyDecision(params: {
  event: ConfigChangeChecker;
  config: TeririStyleConfig;
  previousEnabled: boolean;
  /** 当前窗口是否处于聚焦状态（默认 true；非聚焦后台窗口返回 deferUntilFocus） */
  isWindowFocused?: boolean;
}): AutoSyncDecision {
  const { event, config, previousEnabled, isWindowFocused = true } = params;

  if (!config.autoApplyOnConfigChange) {
    return { kind: 'none' };
  }

  if (!hasStyleAffectingConfigChange(event)) {
    return { kind: 'none' };
  }

  let action: 'apply' | 'restore' | undefined;
  if (config.enabled) {
    action = 'apply';
  } else if (previousEnabled && !config.enabled) {
    // 当全局总开关刚从开启切换为关闭时，自动还原已注入样式
    action = 'restore';
  }

  if (!action) {
    return { kind: 'none' };
  }

  return isWindowFocused
    ? { kind: 'run', action }
    : { kind: 'deferUntilFocus', action };
}

/**
 * 根据当前配置、变更前启用状态、窗口聚焦状态与事件内容，决定是否需要立即自动触发样式应用或还原。
 */
export function shouldTriggerAutoApply(params: {
  event: ConfigChangeChecker;
  config: TeririStyleConfig;
  previousEnabled: boolean;
  /** 当前窗口是否处于聚焦状态（默认 true；非聚焦后台窗口跳过立即写盘，避免多窗口重复同步） */
  isWindowFocused?: boolean;
}): AutoSyncAction {
  const decision = evaluateAutoApplyDecision(params);
  return decision.kind === 'run' ? decision.action : 'none';
}

/**
 * 评估外部自定义 CSS 文件变更时的同步决策：
 * - 区分“窗口聚焦立即同步（run）”、“窗口失焦暂缓至重聚焦（deferUntilFocus）”与“无需同步（none）”。
 */
export function evaluateCustomCssSyncDecision(params: {
  config: TeririStyleConfig;
  /** 当前窗口是否处于聚焦状态（默认 true；非聚焦后台窗口返回 deferUntilFocus） */
  isWindowFocused?: boolean;
}): CustomCssSyncDecision {
  const { config, isWindowFocused = true } = params;

  if (!config.enabled || !config.autoApplyOnConfigChange) {
    return 'none';
  }

  if (config.customCssPath.trim().length === 0) {
    return 'none';
  }

  return isWindowFocused ? 'run' : 'deferUntilFocus';
}

/**
 * 判断外部自定义 CSS 文件变更时是否应立即触发自动同步：
 * 与 shouldTriggerAutoApply 保持一致，仅在当前窗口聚焦、全局启用、自动联动开启且已配置路径时触发，
 * 避免多窗口同时打开时并发争抢文件锁与重复弹出重载提示。
 */
export function shouldTriggerCustomCssSync(params: {
  config: TeririStyleConfig;
  /** 当前窗口是否处于聚焦状态（默认 true；非聚焦后台窗口跳过立即同步） */
  isWindowFocused?: boolean;
}): boolean {
  return evaluateCustomCssSyncDecision(params) === 'run';
}

/**
 * 带防抖合并与嵌套重入抑制的异步任务调度器：
 * - 在连续多次修改配置时，通过 delayMs 防抖合并为一次执行；
 * - 通过 runSuppressed 包裹批量写入操作（如切换预设、多选模块、恢复默认），
 *   彻底避免触发重复的自动注入与重载提示；
 * - 同一时刻仅允许一个回调在途，防止并发写文件竞争。
 */
export class DebouncedTaskRunner {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private suppressionDepth = 0;
  private running = false;
  private pendingAfterRun = false;
  private disposed = false;

  constructor(
    private readonly task: () => void | Promise<void>,
    private readonly delayMs: number = AUTO_APPLY_DEBOUNCE_MS,
  ) {}

  /** 当前是否处于重入抑制窗口内 */
  public get isSuppressed(): boolean {
    return this.suppressionDepth > 0;
  }

  /** 当前是否有尚未触发的防抖定时器 */
  public get hasPendingTimer(): boolean {
    return this.timer !== undefined;
  }

  /**
   * 调度一次防抖任务。若当前处于抑制窗口或已销毁，则静默忽略。
   */
  public schedule(): boolean {
    if (this.disposed || this.suppressionDepth > 0) {
      return false;
    }

    this.cancel();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.executeNow();
    }, this.delayMs);
    return true;
  }

  /** 取消尚未执行的防抖定时器 */
  public cancel(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  /**
   * 在抑制窗口内执行批量配置更新，期间所有 schedule() 调用均会被忽略，
   * 并在开始时自动取消此前排队中的定时器。支持嵌套调用。
   */
  public async runSuppressed<T>(fn: () => Promise<T> | T): Promise<T> {
    this.suppressionDepth += 1;
    this.cancel();
    try {
      return await fn();
    } finally {
      this.suppressionDepth = Math.max(0, this.suppressionDepth - 1);
    }
  }

  private async executeNow(): Promise<void> {
    if (this.disposed) {
      return;
    }
    if (this.running) {
      this.pendingAfterRun = true;
      return;
    }

    this.running = true;
    try {
      await this.task();
    } finally {
      this.running = false;
      if (this.pendingAfterRun && !this.disposed && this.suppressionDepth === 0) {
        this.pendingAfterRun = false;
        this.schedule();
      } else {
        this.pendingAfterRun = false;
      }
    }
  }

  /** 释放定时器资源并阻止后续调度 */
  public dispose(): void {
    this.disposed = true;
    this.pendingAfterRun = false;
    this.cancel();
  }
}
