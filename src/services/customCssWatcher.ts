import * as fs from 'fs';
import * as path from 'path';
import { expandHomePath } from '../styles/generator';

export interface CustomCssWatcherOptions {
  /** 检测到目标外部 CSS 文件发生变更时触发 */
  onChange: (resolvedPath: string) => void;
  /** 监听初始化失败或底层 fs.watch 抛出异常时的非致命回调 */
  onError?: (error: Error, targetPath: string) => void;
  /** 可选自定义 fs.watch 工厂，便于单元测试注入 */
  watchFactory?: typeof fs.watch;
}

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

/**
 * 生命周期受控的外部自定义 CSS 文件监听器：
 * - 基于父目录监听 + 目标文件名过滤，兼容编辑器原子保存（临时文件重命名替换）而不丢失监听；
 * - 路径切换、停用或 dispose() 时立即关闭底层句柄，杜绝资源泄漏；
 * - 对不存在目录、权限受限或平台不支持的监听错误安全降级，不抛出未捕获异常。
 */
export class CustomCssWatcher {
  private watcher: fs.FSWatcher | undefined;
  private watchedPath: string | undefined;
  private disposed = false;
  private readonly watchFactory: typeof fs.watch;

  constructor(private readonly options: CustomCssWatcherOptions) {
    this.watchFactory = options.watchFactory ?? fs.watch;
  }

  /** 当前是否处于活跃监听状态 */
  public get isWatching(): boolean {
    return this.watcher !== undefined;
  }

  /** 当前正在监听的规范化绝对文件路径 */
  public get currentPath(): string | undefined {
    return this.watchedPath;
  }

  /**
   * 同步监听目标与启停状态。
   * 当 enabled 为 false 或 targetPath 为空时自动停止监听；路径未变更且已在监听时保持幂等。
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

    const resolvedPath = path.resolve(expandHomePath(trimmed));
    if (this.watcher && this.watchedPath === resolvedPath) {
      return;
    }

    this.stop();

    const parentDir = path.dirname(resolvedPath);
    const targetFileName = path.basename(resolvedPath);

    try {
      const watcher = this.watchFactory(
        parentDir,
        { persistent: false },
        (_eventType, filename) => {
          if (this.disposed || this.watchedPath !== resolvedPath) {
            return;
          }
          if (isSameFileName(filename, targetFileName)) {
            this.options.onChange(resolvedPath);
          }
        },
      );

      watcher.on('error', (err) => {
        const error = err instanceof Error ? err : new Error(String(err));
        this.stop();
        this.options.onError?.(error, resolvedPath);
      });

      this.watcher = watcher;
      this.watchedPath = resolvedPath;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.stop();
      this.options.onError?.(error, resolvedPath);
    }
  }

  /** 停止当前监听并安全关闭底层句柄 */
  public stop(): void {
    const active = this.watcher;
    this.watcher = undefined;
    this.watchedPath = undefined;
    if (active) {
      try {
        active.close();
      } catch {
        // 忽略关闭已失效监听器时的异常
      }
    }
  }

  /** 彻底销毁监听器并阻止后续重新激活 */
  public dispose(): void {
    this.disposed = true;
    this.stop();
  }
}
