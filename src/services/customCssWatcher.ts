import * as fs from 'fs';
import * as path from 'path';
import { resolveAndValidateCustomCssPath } from '../styles/customCssPath';
import { CustomCssWatcherStatus } from '../types';

/** 外部自定义 CSS 监听器状态快照 */
export interface CustomCssWatcherState {
  readonly status: CustomCssWatcherStatus;
  readonly configuredPath?: string;
  readonly resolvedPath?: string;
  readonly realTargetPath?: string;
  readonly lastError?: string;
  readonly retryCount: number;
}

export interface CustomCssWatcherOptions {
  /** 检测到目标外部 CSS 文件发生变更时触发 */
  onChange: (resolvedPath: string) => void;
  /** 路径校验失败、监听初始化失败或底层 fs.watch 抛出异常时的非致命回调 */
  onError?: (error: Error, targetPath: string) => void;
  /** 监听器健康状态变化时的回调（便于服务层刷新状态或记录日志） */
  onStateChange?: (state: CustomCssWatcherState) => void;
  /** 可选自定义 fs.watch 工厂，便于单元测试注入 */
  watchFactory?: typeof fs.watch;
  /** 失败后的初始退避重试间隔（ms，默认 1000ms） */
  retryBaseDelayMs?: number;
  /** 指数退避最大间隔（ms，默认 30000ms） */
  retryMaxDelayMs?: number;
  /** 最大延迟重试次数（默认 5 次） */
  maxRetries?: number;
}

const DEFAULT_RETRY_BASE_DELAY_MS = 1000;
const DEFAULT_RETRY_MAX_DELAY_MS = 30000;
const DEFAULT_MAX_RETRIES = 5;

function isSameFileName(
  candidate: string | Buffer | null | undefined,
  targetFileName: string,
): boolean {
  if (candidate === null || candidate === undefined) {
    // 部分平台或文件系统在个别事件中不回传文件名，保守视为可能命中（后续内容比对会短路无变更）
    return true;
  }
  const normalized = path.basename(
    typeof candidate === 'string' ? candidate : candidate.toString('utf8'),
  );
  if (process.platform === 'win32' || process.platform === 'darwin') {
    return normalized.toLowerCase() === targetFileName.toLowerCase();
  }
  return normalized === targetFileName;
}

function formatWatchErrorMessage(error: Error, parentDir: string): string {
  const errno = error as NodeJS.ErrnoException;
  if (errno.code === 'ENOENT') {
    return `监听目录不存在，无法建立热更新监听（${parentDir}）。`;
  }
  if (errno.code === 'EACCES' || errno.code === 'EPERM') {
    return `无权访问监听目录（${parentDir}）：${error.message}`;
  }
  return `外部自定义 CSS 监听异常（${parentDir}）：${error.message}`;
}

/**
 * 生命周期受控的外部自定义 CSS 文件监听器：
 * - 统一校验绝对路径 / ~/ 主目录路径并拦截目录路径，避免相对路径漂移与 EISDIR；
 * - 通过 fs.realpathSync 解析符号链接真实目标并监听真实父目录 + 目标文件名，
 *   兼顾 dotfiles 软链与编辑器原子保存（临时文件重命名替换）；
 * - 维护 idle / watching / retrying / error 健康态与最近错误记录，支持带退避间隔与重试上限的延迟恢复；
 * - 路径切换、停用或 dispose() 时彻底清理全部定时器与底层 FSWatcher 句柄，杜绝资源泄漏。
 */
export class CustomCssWatcher {
  private watcher: fs.FSWatcher | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private configuredPath: string | undefined;
  private watchedPath: string | undefined;
  private realTargetPath: string | undefined;
  private status: CustomCssWatcherStatus = 'idle';
  private lastError: string | undefined;
  private retryCount = 0;
  private disposed = false;

  private readonly watchFactory: typeof fs.watch;
  private readonly retryBaseDelayMs: number;
  private readonly retryMaxDelayMs: number;
  private readonly maxRetries: number;

  constructor(private readonly options: CustomCssWatcherOptions) {
    this.watchFactory = options.watchFactory ?? fs.watch;
    this.retryBaseDelayMs = Math.max(
      10,
      options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
    );
    this.retryMaxDelayMs = Math.max(
      this.retryBaseDelayMs,
      options.retryMaxDelayMs ?? DEFAULT_RETRY_MAX_DELAY_MS,
    );
    this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
  }

  /** 当前是否处于活跃监听状态 */
  public get isWatching(): boolean {
    return this.watcher !== undefined && this.status === 'watching';
  }

  /** 当前正在监听的规范化绝对文件路径 */
  public get currentPath(): string | undefined {
    return this.status === 'watching' ? this.watchedPath : undefined;
  }

  /** 获取当前监听器的完整健康状态快照 */
  public getState(): CustomCssWatcherState {
    return {
      status: this.status,
      configuredPath: this.configuredPath,
      resolvedPath: this.watchedPath,
      realTargetPath: this.realTargetPath,
      lastError: this.lastError,
      retryCount: this.retryCount,
    };
  }

  /**
   * 同步监听目标与启停状态。
   * 当 enabled 为 false 或 targetPath 为空时自动停止监听；
   * 路径与真实目标均未变更且正处于监听中（watching）或重试退避中（retrying）时保持幂等。
   */
  public update(targetPath: string | undefined, enabled: boolean): void {
    if (this.disposed) {
      return;
    }

    const trimmed = typeof targetPath === 'string' ? targetPath.trim() : '';
    if (!enabled || !trimmed) {
      this.stop();
      return;
    }

    const validation = resolveAndValidateCustomCssPath(trimmed);
    if (!validation.ok || !validation.resolvedPath) {
      const errorMessage =
        validation.errorMessage ?? `外部自定义 CSS 路径无效（${trimmed}）。`;
      this.clearWatcherAndTimer();
      this.configuredPath = trimmed;
      this.watchedPath = validation.resolvedPath;
      this.realTargetPath = undefined;
      this.status = 'error';
      this.lastError = errorMessage;
      this.retryCount = 0;
      this.emitStateChange();
      this.options.onError?.(
        new Error(errorMessage),
        validation.resolvedPath ?? trimmed,
      );
      return;
    }

    const resolvedPath = validation.resolvedPath;
    const realTargetPath = validation.realTargetPath ?? resolvedPath;
    const isSameTarget =
      this.configuredPath === trimmed &&
      this.watchedPath === resolvedPath &&
      this.realTargetPath === realTargetPath;

    if (
      isSameTarget &&
      ((this.watcher !== undefined && this.status === 'watching') ||
        (this.retryTimer !== undefined && this.status === 'retrying'))
    ) {
      return;
    }

    this.clearWatcherAndTimer();
    this.configuredPath = trimmed;
    this.watchedPath = resolvedPath;
    this.realTargetPath = realTargetPath;
    this.retryCount = 0;
    this.lastError = undefined;
    this.attachWatcher();
  }

  /** 停止当前监听、取消所有重试定时器并重置为空闲状态 */
  public stop(): void {
    const hadState =
      this.watcher !== undefined ||
      this.retryTimer !== undefined ||
      this.status !== 'idle' ||
      this.configuredPath !== undefined ||
      this.watchedPath !== undefined ||
      this.lastError !== undefined;

    this.clearWatcherAndTimer();
    this.configuredPath = undefined;
    this.watchedPath = undefined;
    this.realTargetPath = undefined;
    this.status = 'idle';
    this.lastError = undefined;
    this.retryCount = 0;

    if (hadState) {
      this.emitStateChange();
    }
  }

  /** 彻底销毁监听器并阻止后续重新激活 */
  public dispose(): void {
    this.disposed = true;
    this.stop();
  }

  private attachWatcher(): void {
    if (this.disposed || !this.configuredPath || !this.watchedPath) {
      return;
    }

    // 每次挂载或延迟重试前重新解析路径，捕获目录新建或符号链接目标切换
    const validation = resolveAndValidateCustomCssPath(this.configuredPath);
    if (!validation.ok || !validation.resolvedPath) {
      const errorMessage =
        validation.errorMessage ??
        `外部自定义 CSS 路径无效（${this.configuredPath}）。`;
      this.clearWatcherAndTimer();
      this.watchedPath = validation.resolvedPath;
      this.realTargetPath = undefined;
      this.status = 'error';
      this.lastError = errorMessage;
      this.emitStateChange();
      this.options.onError?.(
        new Error(errorMessage),
        validation.resolvedPath ?? this.configuredPath,
      );
      return;
    }

    const resolvedPath = validation.resolvedPath;
    const realTargetPath = validation.realTargetPath ?? resolvedPath;
    this.watchedPath = resolvedPath;
    this.realTargetPath = realTargetPath;

    const parentDir = path.dirname(realTargetPath);
    const targetFileName = path.basename(realTargetPath);
    const aliasFileName = path.basename(resolvedPath);

    try {
      const watcher = this.watchFactory(
        parentDir,
        { persistent: false },
        (_eventType, filename) => {
          if (this.disposed || this.watchedPath !== resolvedPath) {
            return;
          }
          if (
            isSameFileName(filename, targetFileName) ||
            (aliasFileName !== targetFileName &&
              path.dirname(resolvedPath) === parentDir &&
              isSameFileName(filename, aliasFileName))
          ) {
            this.options.onChange(resolvedPath);
          }
        },
      );

      watcher.on('error', (err) => {
        if (this.disposed || this.watcher !== watcher) {
          return;
        }
        const error = err instanceof Error ? err : new Error(String(err));
        this.handleWatchFailure(error, parentDir, resolvedPath);
      });

      this.watcher = watcher;
      this.status = 'watching';
      this.lastError = undefined;
      this.retryCount = 0;
      this.emitStateChange();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.handleWatchFailure(error, parentDir, resolvedPath);
    }
  }

  private handleWatchFailure(
    error: Error,
    parentDir: string,
    resolvedPath: string,
  ): void {
    this.clearWatcherAndTimer();

    const formattedMessage = formatWatchErrorMessage(error, parentDir);
    this.lastError = formattedMessage;

    if (!this.disposed && this.retryCount < this.maxRetries) {
      const delay = Math.min(
        this.retryMaxDelayMs,
        this.retryBaseDelayMs * Math.pow(2, this.retryCount),
      );
      this.retryCount += 1;
      this.status = 'retrying';
      this.emitStateChange();
      this.options.onError?.(error, resolvedPath);

      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        if (!this.disposed) {
          this.attachWatcher();
        }
      }, delay);
      if (typeof this.retryTimer.unref === 'function') {
        this.retryTimer.unref();
      }
      return;
    }

    this.status = 'error';
    this.emitStateChange();
    this.options.onError?.(error, resolvedPath);
  }

  private clearWatcherAndTimer(): void {
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
    const active = this.watcher;
    this.watcher = undefined;
    if (active) {
      try {
        active.close();
      } catch {
        // 忽略关闭已失效监听器时的异常
      }
    }
  }

  private emitStateChange(): void {
    this.options.onStateChange?.(this.getState());
  }
}
