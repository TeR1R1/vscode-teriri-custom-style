import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { BACKUP_SUFFIX, DEFAULT_STATE_FILE_PATH } from '../constants';
import { InjectionResult, PersistedInjectionState } from '../types';
import { classifyFsError, InjectorError } from './errors';
import {
  injectCssIntoHtml,
  isHtmlPatched,
  removeCssFromHtml,
} from './htmlPatcher';

const LOCK_SUFFIX = '.teriri-lock';
const DEFAULT_LOCK_STALE_MS = 10_000;
const DEFAULT_LOCK_TIMEOUT_MS = 2_000;
const LOCK_RETRY_INTERVAL_MS = 40;

export interface FileInjectorOptions {
  /** 持久化状态文件路径（便于单元测试隔离） */
  stateFilePath?: string;
  /** 操作系统标识（便于单元测试验证不同平台的权限指引） */
  platform?: NodeJS.Platform;
  /** 锁文件过期回收阈值（毫秒，默认 10000） */
  lockStaleMs?: number;
  /** 等待跨进程文件锁的最长超时时间（毫秒，默认 2000） */
  lockTimeoutMs?: number;
}

/** 获取指定 workbench.html 对应的备份文件路径 */
export function getBackupPath(targetPath: string): string {
  return `${targetPath}${BACKUP_SUFFIX}`;
}

/** 获取指定 workbench.html 对应的同目录互斥锁文件路径 */
export function getLockPath(targetPath: string): string {
  return `${targetPath}${LOCK_SUFFIX}`;
}

/** 同步短暂休眠（用于跨进程文件锁的轻量退避重试） */
function sleepSync(ms: number): void {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

/**
 * 同目录临时文件 + renameSync 原子写入：
 * 避免直接截断覆写目标文件导致多窗口并发读取到空内容或半写入文件；
 * 异常时尽力清理残留临时文件。
 */
function writeFileAtomicSync(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const uniqueToken = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const tempPath = path.join(dir, `.${base}.teriri-tmp-${uniqueToken}`);

  try {
    fs.writeFileSync(tempPath, content, 'utf8');
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    } catch {
      // 忽略临时文件清理异常，优先抛出原始写入错误
    }
    throw error;
  }
}

/**
 * 基于同目录独占锁文件（O_CREAT | O_EXCL）的轻量跨进程互斥：
 * - 串行化多窗口对同一 workbench.html 的读写操作；
 * - 若锁文件 mtime 超过 staleMs（默认 10 秒），视为进程异常崩溃遗留的过期锁并安全回收；
 * - 若因权限或只读文件系统无法创建锁文件，直接转换为面向 targetPath 的 InjectorError。
 */
function withFileLock<T>(
  targetPath: string,
  options: FileInjectorOptions,
  fn: () => T,
): T {
  const platform = options.platform ?? process.platform;
  const lockStaleMs = options.lockStaleMs ?? DEFAULT_LOCK_STALE_MS;
  const lockTimeoutMs = options.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const lockPath = getLockPath(targetPath);
  const deadline = Date.now() + lockTimeoutMs;

  let lockAcquired = false;

  while (!lockAcquired) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      let writeSucceeded = false;
      try {
        fs.writeSync(
          fd,
          JSON.stringify({ pid: process.pid, createdAt: Date.now() }),
        );
        writeSucceeded = true;
      } finally {
        try {
          fs.closeSync(fd);
        } catch {
          // 忽略关闭句柄异常，确保继续执行失败时的锁清理
        }
        if (!writeSucceeded) {
          try {
            fs.unlinkSync(lockPath);
          } catch {
            // 忽略锁文件清理异常，优先抛出原始写入错误
          }
        }
      }
      lockAcquired = true;
    } catch (error) {
      const errObj = error as NodeJS.ErrnoException | undefined;
      if (errObj?.code !== 'EEXIST') {
        throw classifyFsError(error, targetPath, platform);
      }

      // 检查锁文件是否已过期（例如前序进程异常崩溃）
      try {
        const stat = fs.statSync(lockPath);
        if (Date.now() - stat.mtimeMs >= lockStaleMs) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch (statError) {
        const statErrObj = statError as NodeJS.ErrnoException | undefined;
        if (statErrObj?.code === 'ENOENT') {
          // 锁刚好被其他窗口释放，立即重试
          continue;
        }
      }

      if (Date.now() >= deadline) {
        throw new InjectorError(
          'IO_ERROR',
          `等待目标文件操作锁超时（可能有其他编辑器窗口正在同步样式）：${targetPath}`,
          `请稍候片刻重试；若确认无其他窗口正在修改样式，可手动删除锁文件后重试：${lockPath}`,
          targetPath,
          error,
        );
      }

      sleepSync(LOCK_RETRY_INTERVAL_MS);
    }
  }

  try {
    return fn();
  } finally {
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // 忽略锁释放异常
    }
  }
}

/** 读取已记录的注入状态（供卸载钩子清理使用） */
export function readPersistedState(
  stateFilePath: string = DEFAULT_STATE_FILE_PATH,
): PersistedInjectionState {
  try {
    if (!fs.existsSync(stateFilePath)) {
      return { injectedPaths: [], updatedAt: '' };
    }
    const raw = fs.readFileSync(stateFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedInjectionState>;
    const paths = Array.isArray(parsed.injectedPaths)
      ? parsed.injectedPaths.filter((p): p is string => typeof p === 'string')
      : [];
    return {
      injectedPaths: paths,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return { injectedPaths: [], updatedAt: '' };
  }
}

function writePersistedState(
  state: PersistedInjectionState,
  stateFilePath: string = DEFAULT_STATE_FILE_PATH,
): void {
  try {
    fs.mkdirSync(path.dirname(stateFilePath), { recursive: true });
    writeFileAtomicSync(stateFilePath, JSON.stringify(state, null, 2));
  } catch {
    // 状态文件写入失败不应阻断核心注入流程
  }
}

function recordInjectedPath(
  targetPath: string,
  stateFilePath: string = DEFAULT_STATE_FILE_PATH,
): void {
  const state = readPersistedState(stateFilePath);
  const nextPaths = Array.from(new Set([...state.injectedPaths, targetPath]));
  writePersistedState(
    {
      injectedPaths: nextPaths,
      updatedAt: new Date().toISOString(),
    },
    stateFilePath,
  );
}

function forgetInjectedPath(
  targetPath: string,
  stateFilePath: string = DEFAULT_STATE_FILE_PATH,
): void {
  const state = readPersistedState(stateFilePath);
  const nextPaths = state.injectedPaths.filter((p) => p !== targetPath);
  writePersistedState(
    {
      injectedPaths: nextPaths,
      updatedAt: new Date().toISOString(),
    },
    stateFilePath,
  );
}

/**
 * 将生成的 CSS 安全注入到目标 workbench.html：
 * - 通过同目录跨进程文件锁串行化多窗口并发读写；
 * - 若目标文件已注入、备份已存在且生成结果与当前文件内容完全一致，直接返回 noop 并跳过写盘；
 * - 若目标文件尚未注入（包含 VS Code 自动更新后覆盖为新纯净文件的情况），先校验内容非空再原子创建/刷新纯净备份；
 * - 若目标文件已注入但备份缺失，先剥离注入区块并校验非空后原子补建纯净备份；
 * - 原子写入新的注入区块并记录路径供卸载钩子使用。
 */
export function applyCssToFile(
  targetPath: string,
  css: string,
  options: FileInjectorOptions = {},
): InjectionResult {
  const platform = options.platform ?? process.platform;
  const stateFilePath = options.stateFilePath ?? DEFAULT_STATE_FILE_PATH;
  const backupPath = getBackupPath(targetPath);

  if (!fs.existsSync(targetPath)) {
    throw new InjectorError(
      'TARGET_NOT_FOUND',
      `未找到目标文件：${targetPath}`,
      '请检查设置项 teririStyle.workbenchHtmlPath 是否正确，或留空以自动探测当前编辑器路径。',
      targetPath,
    );
  }

  return withFileLock(targetPath, options, () => {
    let originalContent: string;
    try {
      originalContent = fs.readFileSync(targetPath, 'utf8');
    } catch (error) {
      throw classifyFsError(error, targetPath, platform);
    }

    const alreadyPatched = isHtmlPatched(originalContent);
    const backupExists = fs.existsSync(backupPath);
    const { html: patchedHtml } = injectCssIntoHtml(originalContent, css);

    // 内容无变更且备份已存在时短路返回，避免无意义写盘与重复触发重载提示
    if (alreadyPatched && backupExists && patchedHtml === originalContent) {
      recordInjectedPath(targetPath, stateFilePath);
      return {
        action: 'noop',
        targetPath,
        backupPath,
        backupCreated: false,
      };
    }

    let backupCreated = false;

    try {
      if (!alreadyPatched) {
        // 防止异常空内容覆写纯净备份
        if (originalContent.trim().length === 0) {
          throw new InjectorError(
            'IO_ERROR',
            `目标文件内容为空，已中止创建备份并拒绝注入：${targetPath}`,
            '目标 workbench.html 当前为空文件，请检查编辑器安装完整性或重新安装后再试。',
            targetPath,
          );
        }
        // 目标文件为纯净状态（首次注入或编辑器版本升级后），原子刷新纯净备份
        writeFileAtomicSync(backupPath, originalContent);
        backupCreated = true;
      } else if (!backupExists) {
        // 已注入但备份被外部删除时，从剥离标记后的内容补建纯净备份
        const cleanSnapshot = removeCssFromHtml(originalContent).html;
        if (cleanSnapshot.trim().length === 0) {
          throw new InjectorError(
            'IO_ERROR',
            `剥离注入区块后内容为空，已中止补建备份：${targetPath}`,
            '请检查目标 workbench.html 文件内容是否完整。',
            targetPath,
          );
        }
        writeFileAtomicSync(backupPath, cleanSnapshot);
        backupCreated = true;
      }
    } catch (error) {
      // 传入已存在的 targetPath，避免权限修复命令指向尚未创建的 .teriri-backup 或临时文件
      throw classifyFsError(error, targetPath, platform);
    }

    try {
      writeFileAtomicSync(targetPath, patchedHtml);
    } catch (error) {
      throw classifyFsError(error, targetPath, platform);
    }

    recordInjectedPath(targetPath, stateFilePath);

    return {
      action: alreadyPatched ? 'updated' : 'injected',
      targetPath,
      backupPath,
      backupCreated,
    };
  });
}

/**
 * 将目标 workbench.html 还原为注入前的原始状态，并清理备份文件。
 * - 通过同目录跨进程文件锁串行化多窗口并发读写；
 * - 还原前先校验目标文件是否仍含有效注入标记：若目标文件已为纯净状态（如 VS Code 自动升级覆盖后的新版文件），
 *   禁止用陈旧备份覆写目标文件，仅清理陈旧备份与持久化路径记录并返回 noop；
 * - 若目标文件仍处于已注入状态，优先从非空有效备份原子还原；若备份缺失或内容为空（如异常截断导致的损坏备份），
 *   先尽力清理损坏备份并回退到通过起止注释标记彻底清除注入区块的安全还原路径。
 */
export function restoreFile(
  targetPath: string,
  options: FileInjectorOptions = {},
): InjectionResult {
  const platform = options.platform ?? process.platform;
  const stateFilePath = options.stateFilePath ?? DEFAULT_STATE_FILE_PATH;
  const backupPath = getBackupPath(targetPath);

  if (!fs.existsSync(targetPath)) {
    throw new InjectorError(
      'TARGET_NOT_FOUND',
      `未找到目标文件：${targetPath}`,
      '请检查设置项 teririStyle.workbenchHtmlPath 是否正确，或留空以自动探测当前编辑器路径。',
      targetPath,
    );
  }

  return withFileLock(targetPath, options, () => {
    let currentContent: string;
    try {
      currentContent = fs.readFileSync(targetPath, 'utf8');
    } catch (error) {
      throw classifyFsError(error, targetPath, platform);
    }

    // 目标文件已是纯净状态（例如编辑器自动升级替换后的新版文件），禁止用旧备份覆写
    if (!isHtmlPatched(currentContent)) {
      if (fs.existsSync(backupPath)) {
        try {
          fs.unlinkSync(backupPath);
        } catch {
          // 陈旧备份删除失败不影响主文件保持纯净与状态清理
        }
      }
      forgetInjectedPath(targetPath, stateFilePath);
      return {
        action: 'noop',
        targetPath,
        backupPath,
        backupCreated: false,
      };
    }

    const hasBackup = fs.existsSync(backupPath);

    if (hasBackup) {
      let backupContent: string;
      try {
        backupContent = fs.readFileSync(backupPath, 'utf8');
      } catch (error) {
        throw classifyFsError(error, backupPath, platform);
      }

      // 兜底确保备份内容中不含残留注入标记
      const cleanContent = isHtmlPatched(backupContent)
        ? removeCssFromHtml(backupContent).html
        : backupContent;

      if (cleanContent.trim().length > 0) {
        try {
          writeFileAtomicSync(targetPath, cleanContent);
        } catch (error) {
          throw classifyFsError(error, targetPath, platform);
        }

        try {
          fs.unlinkSync(backupPath);
        } catch {
          // 备份删除失败不影响主文件已还原的结果
        }

        forgetInjectedPath(targetPath, stateFilePath);

        return {
          action: 'restored',
          targetPath,
          backupPath,
          backupCreated: false,
        };
      }

      // 备份内容为空或纯空白（如异常截断导致的损坏备份）：禁止用空内容覆写目标文件，
      // 尽力清理损坏备份后回退到基于 currentContent 剥离注入区块的安全还原路径
      try {
        fs.unlinkSync(backupPath);
      } catch {
        // 损坏备份删除失败不影响后续通过注释标记安全还原主文件
      }
    }

    // 无备份文件或备份已损坏时，直接剥离当前目标文件中的注入区块
    const { html: cleanedHtml, removed } = removeCssFromHtml(currentContent);
    if (!removed) {
      forgetInjectedPath(targetPath, stateFilePath);
      return {
        action: 'noop',
        targetPath,
        backupPath,
        backupCreated: false,
      };
    }

    try {
      writeFileAtomicSync(targetPath, cleanedHtml);
    } catch (error) {
      throw classifyFsError(error, targetPath, platform);
    }

    forgetInjectedPath(targetPath, stateFilePath);

    return {
      action: 'restored',
      targetPath,
      backupPath,
      backupCreated: false,
    };
  });
}

/**
 * 清理状态文件中记录的全部已注入目标文件（用于扩展卸载钩子）。
 */
export function cleanupAllInjectedFiles(
  options: FileInjectorOptions = {},
): { restored: string[]; failed: Array<{ path: string; error: string }> } {
  const stateFilePath = options.stateFilePath ?? DEFAULT_STATE_FILE_PATH;
  const state = readPersistedState(stateFilePath);
  const restored: string[] = [];
  const failed: Array<{ path: string; error: string }> = [];

  for (const targetPath of state.injectedPaths) {
    if (!fs.existsSync(targetPath)) {
      forgetInjectedPath(targetPath, stateFilePath);
      continue;
    }
    try {
      const result = restoreFile(targetPath, options);
      if (result.action === 'restored') {
        restored.push(targetPath);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      failed.push({ path: targetPath, error: msg });
    }
  }

  return { restored, failed };
}
