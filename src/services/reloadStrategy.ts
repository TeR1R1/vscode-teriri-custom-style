import { ReloadStrategy } from '../types';
import { BUTTON_LABELS } from '../ui/copy';

/** 重载确认通知操作按钮文案 */
export const RELOAD_NOW_BUTTON = BUTTON_LABELS.reloadNow;
export const RELOAD_LATER_BUTTON = BUTTON_LABELS.reloadLater;

/** 非阻塞重载策略派发器的可注入外部依赖（便于单元测试脱离 VS Code 运行时） */
export interface ReloadStrategyDeps {
  showInformationMessage: (
    message: string,
    ...items: string[]
  ) => PromiseLike<string | undefined>;
  reloadWindow: () => PromiseLike<unknown>;
  onError?: (error: unknown) => void;
}

function runNonBlocking(
  fn: () => PromiseLike<unknown>,
  onError?: (error: unknown) => void,
): void {
  try {
    void Promise.resolve(fn()).catch((error) => {
      onError?.(error);
    });
  } catch (error) {
    onError?.(error);
  }
}

/**
 * 非阻塞重载策略派发器：
 * - `auto`：非阻塞发送提示通知并立即触发窗口重载，不被无按钮通知的自动关闭超时阻塞；
 * - `none`：非阻塞发送提示通知并立即返回；
 * - `prompt`：非阻塞弹出带操作按钮的通知，在回调中触发重载，并通过状态位防止并发堆叠多个相同弹窗。
 */
export class ReloadStrategyDispatcher {
  private promptOpen = false;

  constructor(private readonly deps: ReloadStrategyDeps) {}

  /** 当前是否已有未关闭的重载确认弹窗 */
  public get isPromptOpen(): boolean {
    return this.promptOpen;
  }

  /** 按策略非阻塞派发重载通知与窗口重载命令 */
  public dispatch(strategy: ReloadStrategy, successSummary: string): void {
    if (strategy === 'auto') {
      runNonBlocking(
        () =>
          this.deps.showInformationMessage(
            `${successSummary}正在自动重新加载窗口以使更改生效…`,
          ),
        this.deps.onError,
      );
      runNonBlocking(() => this.deps.reloadWindow(), this.deps.onError);
      return;
    }

    if (strategy === 'none') {
      runNonBlocking(
        () =>
          this.deps.showInformationMessage(
            `${successSummary}请稍后手动重新加载窗口以使更改生效。`,
          ),
        this.deps.onError,
      );
      return;
    }

    // prompt 模式并发去重：已有弹窗打开时不再重复弹出
    if (this.promptOpen) {
      return;
    }
    this.promptOpen = true;

    let promptPromise: PromiseLike<string | undefined>;
    try {
      promptPromise = this.deps.showInformationMessage(
        `${successSummary}需要重新加载窗口后生效。`,
        RELOAD_NOW_BUTTON,
        RELOAD_LATER_BUTTON,
      );
    } catch (error) {
      this.promptOpen = false;
      this.deps.onError?.(error);
      return;
    }

    void Promise.resolve(promptPromise)
      .then((choice) => {
        if (choice === RELOAD_NOW_BUTTON) {
          return this.deps.reloadWindow();
        }
        return undefined;
      })
      .catch((error) => {
        this.deps.onError?.(error);
      })
      .finally(() => {
        this.promptOpen = false;
      });
  }
}
