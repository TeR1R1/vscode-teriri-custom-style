import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { BACKUP_SUFFIX, DEFAULT_STATE_FILE_PATH } from '../constants';
import {
  InjectionResult,
  PersistedInjectionState,
  PersistedOwnerRecord,
} from '../types';
import {
  classifyFsError,
  InjectorError,
  markTransientLockError,
} from './errors';
import {
  injectCssIntoHtml,
  isHtmlPatched,
  removeCssFromHtml,
} from './htmlPatcher';

const LOCK_SUFFIX = '.teriri-lock';
const RECLAIM_LOCK_SUFFIX = '.reclaim';
const DEFAULT_LOCK_STALE_MS = 10_000;
const DEFAULT_LOCK_TIMEOUT_MS = 2_000;
const LOCK_RETRY_INTERVAL_MS = 40;
const WIN32_RENAME_RETRY_DELAYS_MS = [20, 40, 80, 160] as const;

export interface FileInjectorOptions {
  /** 持久化状态文件路径（便于单元测试或环境变量隔离） */
  stateFilePath?: string;
  /** 当前编辑器归属标识（通常为规范化的扩展根目录，支持多编辑器隔离卸载） */
  ownerId?: string;
  /** 当前编辑器的 appRoot 路径（可选写入状态文件用于诊断） */
  appRoot?: string;
  /** 操作系统标识（便于单元测试验证不同平台的权限指引与重试策略） */
  platform?: NodeJS.Platform;
  /** 锁文件过期回收阈值（毫秒，默认 10000） */
  lockStaleMs?: number;
  /** 等待跨进程文件锁的最长超时时间（毫秒，默认 2000） */
  lockTimeoutMs?: number;
  /** 内部测试注入：自定义 rename 实现（用于模拟 Windows 瞬态 EPERM / EBUSY） */
  renameFn?: (oldPath: string, newPath: string) => void;
  /** 内部测试注入：自定义异步休眠函数（用于加速重试与锁等待测试） */
  sleepFn?: (ms: number) => Promise<void>;
}

interface InternalFileInjectorOptions extends FileInjectorOptions {
  /** 内部标志：由 cleanupAllInjectedFiles 统一批量更新状态文件时跳过单文件状态写入 */
  skipStateUpdate?: boolean;
}

interface LockPayload {
  pid: number;
  token: string;
  createdAt: number;
}

interface PersistedStateOnDisk {
  version: 2;
  owners: Record<string, PersistedOwnerRecord>;
  legacyPaths: string[];
  updatedAt: string;
}

/** 获取指定 workbench.html 对应的备份文件路径 */
export function getBackupPath(targetPath: string): string {
  return `${targetPath}${BACKUP_SUFFIX}`;
}

/** 获取指定目标文件对应的同目录互斥锁文件路径 */
export function getLockPath(targetPath: string): string {
  return `${targetPath}${LOCK_SUFFIX}`;
}

/** 规范化归属标识（去除首尾空白与多余尾分隔符，Windows 平台统一小写） */
export function normalizeOwnerId(
  rawOwnerId: string | undefined,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (!rawOwnerId) {
    return undefined;
  }
  const trimmed = rawOwnerId.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  let normalized = trimmed;
  // 去除非根目录的末尾路径分隔符
  if (
    normalized.length > 1 &&
    !/^[a-zA-Z]:[\\/]$/.test(normalized)
  ) {
    normalized = normalized.replace(/[\\/]+$/, '');
  }
  return platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/**
 * 由扩展安装目录（例如 `~/.vscode/extensions/teriri.vscode-teriri-custom-style-1.0.0`）
 * 推导规范化的编辑器扩展根目录作为 `ownerId`（例如 `~/.vscode/extensions`），
 * 保证同一编辑器在扩展升级前后及卸载钩子中推导出一致的归属标识。
 */
export function deriveOwnerIdFromExtensionPath(
  extensionPath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const pathImpl = platform === 'win32' ? path.win32 : path.posix;
  const resolved =
    platform === process.platform
      ? path.resolve(extensionPath)
      : pathImpl.resolve(extensionPath);
  const parentDir = pathImpl.dirname(resolved);
  return normalizeOwnerId(parentDir, platform) ?? parentDir;
}

/** 异步非阻塞休眠 */
function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function resolveStateFilePath(options: FileInjectorOptions): string {
  const fromOption = options.stateFilePath?.trim();
  if (fromOption) {
    return fromOption;
  }
  const fromEnv = process.env.TERIRI_STYLE_STATE_FILE?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  return DEFAULT_STATE_FILE_PATH;
}

function resolveOwnerId(options: FileInjectorOptions): string | undefined {
  const platform = options.platform ?? process.platform;
  const raw = options.ownerId ?? process.env.TERIRI_STYLE_OWNER_ID;
  return normalizeOwnerId(raw, platform);
}

/**
 * 将路径归一化为用于去重与归属判定的稳定键：
 * - 对磁盘上已存在的路径优先调用 `fs.realpathSync` 解析符号链接真实目标，避免软链路径与真实路径分裂；
 * - 当目标文件尚不存在或 `fs.realpathSync(filePath)` 抛错时，优先解析 `path.dirname(filePath)` 的真实路径再拼接文件名，
 *   防止祖先目录为符号链接（如 macOS `/tmp -> /private/tmp` 或软链安装目录）时误判路径不一致；
 * - 仅当父目录同样无法解析时安全回退至 `path.resolve`；
 * - Windows 平台统一转小写以匹配大小写不敏感文件系统。
 */
export function normalizePathKey(
  filePath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  let resolved: string;
  try {
    resolved = fs.realpathSync(filePath);
  } catch {
    try {
      const realParentDir = fs.realpathSync(path.dirname(filePath));
      resolved = path.join(realParentDir, path.basename(filePath));
    } catch {
      resolved = path.resolve(filePath);
    }
  }
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * 只读判断持久化状态中是否存在当前 `ownerId` 对指定目标路径（按真实路径归一化）的注入记录。
 * 不获取任何文件锁，专用于激活期轻量升级覆写自检。
 */
export function hasOwnerInjectedPath(
  targetPath: string,
  options: FileInjectorOptions = {},
): boolean {
  const ownerId = resolveOwnerId(options);
  if (!ownerId) {
    return false;
  }
  const platform = options.platform ?? process.platform;
  const stateFilePath = resolveStateFilePath(options);
  const state = readPersistedState(stateFilePath);
  const ownerRecord = state.owners[ownerId];
  if (!ownerRecord || ownerRecord.injectedPaths.length === 0) {
    return false;
  }
  const targetKey = normalizePathKey(targetPath, platform);
  return ownerRecord.injectedPaths.some(
    (recordedPath) => normalizePathKey(recordedPath, platform) === targetKey,
  );
}

function createEmptyState(): PersistedInjectionState {
  return {
    version: 2,
    owners: {},
    legacyPaths: [],
    injectedPaths: [],
    updatedAt: '',
  };
}

function computeAllInjectedPaths(
  owners: Record<string, PersistedOwnerRecord>,
  legacyPaths: string[],
): string[] {
  const unique = new Set<string>();
  for (const record of Object.values(owners)) {
    for (const p of record.injectedPaths) {
      unique.add(p);
    }
  }
  for (const p of legacyPaths) {
    unique.add(p);
  }
  return Array.from(unique);
}

function parseLockPayload(lockPath: string): LockPayload | undefined {
  try {
    const raw = fs.readFileSync(lockPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LockPayload>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed.pid === 'number' &&
      typeof parsed.createdAt === 'number'
    ) {
      return {
        pid: parsed.pid,
        token: parsed.token,
        createdAt: parsed.createdAt,
      };
    }
  } catch {
    // 锁文件可能正在写入、已被删除或为旧格式，按无有效 payload 处理
  }
  return undefined;
}

/**
 * 异步原子写入（同真实目录临时文件 + rename）：
 * - 若目标路径已存在（含符号链接），通过 `fs.realpathSync` 解析真实文件路径并在真实目录写临时文件，
 *   避免符号链接被普通文件替换；若为悬空符号链接则抛出 `ENOENT`（映射为 `TARGET_NOT_FOUND`）；
 * - 非 Windows 平台保留原文件 POSIX 权限位（`stat.mode & 0o777`），写入后显式 `chmodSync` 避免受 `umask` 影响；
 * - Windows 平台 `rename` 遇到瞬态 `EPERM` 或 `EBUSY` 时采用非阻塞指数退避重试（20/40/80/160ms），
 *   重试耗尽后对 `EPERM` 标记为瞬态锁定以与纯权限不足准确区分；
 * - 异常时尽力清理残留临时文件。
 */
async function writeFileAtomic(
  filePath: string,
  content: string,
  options: {
    platform?: NodeJS.Platform;
    renameFn?: (oldPath: string, newPath: string) => void;
    sleepFn?: (ms: number) => Promise<void>;
  } = {},
): Promise<void> {
  const platform = options.platform ?? process.platform;
  const renameFn = options.renameFn ?? fs.renameSync;
  const sleepFn = options.sleepFn ?? defaultSleep;

  let realTargetPath = filePath;
  let originalMode: number | undefined;

  let targetEntryExists = false;
  try {
    fs.lstatSync(filePath);
    targetEntryExists = true;
  } catch (lstatError) {
    const errObj = lstatError as NodeJS.ErrnoException | undefined;
    if (errObj?.code !== 'ENOENT') {
      throw lstatError;
    }
  }

  if (targetEntryExists) {
    // 解析符号链接指向的真实文件；若为悬空符号链接则直接抛出 ENOENT
    realTargetPath = fs.realpathSync(filePath);
    if (platform !== 'win32') {
      const stat = fs.statSync(realTargetPath);
      originalMode = stat.mode & 0o777;
    }
  }

  const dir = path.dirname(realTargetPath);
  const base = path.basename(realTargetPath);
  const uniqueToken = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const tempPath = path.join(dir, `.${base}.teriri-tmp-${uniqueToken}`);

  try {
    fs.writeFileSync(tempPath, content, 'utf8');
    if (originalMode !== undefined && platform !== 'win32') {
      fs.chmodSync(tempPath, originalMode);
    }

    if (platform === 'win32') {
      const maxAttempts = WIN32_RENAME_RETRY_DELAYS_MS.length + 1;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        try {
          renameFn(tempPath, realTargetPath);
          break;
        } catch (renameError) {
          const errObj = renameError as NodeJS.ErrnoException | undefined;
          const isTransient =
            errObj?.code === 'EPERM' || errObj?.code === 'EBUSY';
          if (!isTransient) {
            throw renameError;
          }
          if (attempt < WIN32_RENAME_RETRY_DELAYS_MS.length) {
            await sleepFn(WIN32_RENAME_RETRY_DELAYS_MS[attempt]);
            continue;
          }
          if (errObj?.code === 'EPERM' && typeof renameError === 'object' && renameError !== null) {
            markTransientLockError(renameError);
          }
          throw renameError;
        }
      }
    } else {
      renameFn(tempPath, realTargetPath);
    }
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
 * 在独占回收保护锁下安全验证并清理过期锁，避免多进程并发回收过期锁时产生 TOCTOU 竞态误删新锁。
 */
function tryReclaimStaleLock(
  lockPath: string,
  expectedStat: fs.Stats,
  expectedToken: string | undefined,
  lockStaleMs: number,
): boolean {
  const reclaimLockPath = `${lockPath}${RECLAIM_LOCK_SUFFIX}`;
  let reclaimAcquired = false;

  try {
    const fd = fs.openSync(reclaimLockPath, 'wx');
    try {
      fs.writeSync(
        fd,
        JSON.stringify({ pid: process.pid, createdAt: Date.now() }),
      );
    } finally {
      try {
        fs.closeSync(fd);
      } catch {
        // 忽略关闭句柄异常
      }
    }
    reclaimAcquired = true;
  } catch (error) {
    const errObj = error as NodeJS.ErrnoException | undefined;
    if (errObj?.code === 'EEXIST') {
      // 若回收保护锁自身也已过期，尽力清理以便下次重试
      try {
        const reclaimStat = fs.statSync(reclaimLockPath);
        if (Date.now() - reclaimStat.mtimeMs >= lockStaleMs) {
          fs.unlinkSync(reclaimLockPath);
        }
      } catch {
        // 忽略并发清理异常
      }
    }
    return false;
  }

  try {
    const currentStat = fs.statSync(lockPath);
    const stillStale = Date.now() - currentStat.mtimeMs >= lockStaleMs;
    const sameFileIdentity =
      currentStat.ino === expectedStat.ino &&
      currentStat.mtimeMs === expectedStat.mtimeMs;
    const currentToken = parseLockPayload(lockPath)?.token;
    const sameToken = currentToken === expectedToken;

    if (stillStale && sameFileIdentity && sameToken) {
      fs.unlinkSync(lockPath);
      return true;
    }
    return false;
  } catch (error) {
    const errObj = error as NodeJS.ErrnoException | undefined;
    return errObj?.code === 'ENOENT';
  } finally {
    if (reclaimAcquired) {
      try {
        fs.unlinkSync(reclaimLockPath);
      } catch {
        // 忽略保护锁清理异常
      }
    }
  }
}

/**
 * 基于同目录独占锁文件（O_CREAT | O_EXCL）的异步非阻塞跨进程互斥：
 * - 锁文件写入唯一随机 `token`，释放前核对 `token` 归属防止误删其他进程的新锁；
 * - 过期锁回收通过独占保护锁二次校验 `ino`、`mtimeMs` 与 `token`，消除 TOCTOU 竞态；
 * - 锁等待通过非阻塞 `setTimeout` 重试，不冻结 VS Code 扩展宿主事件循环。
 */
async function withFileLock<T>(
  lockTargetPath: string,
  reportTargetPath: string,
  options: FileInjectorOptions,
  fn: () => Promise<T> | T,
): Promise<T> {
  const platform = options.platform ?? process.platform;
  const lockStaleMs = options.lockStaleMs ?? DEFAULT_LOCK_STALE_MS;
  const lockTimeoutMs = options.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const lockPath = getLockPath(lockTargetPath);
  const deadline = Date.now() + lockTimeoutMs;
  const token = crypto.randomBytes(12).toString('hex');

  let lockAcquired = false;

  while (!lockAcquired) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      let writeSucceeded = false;
      try {
        const payload: LockPayload = {
          pid: process.pid,
          token,
          createdAt: Date.now(),
        };
        fs.writeSync(fd, JSON.stringify(payload));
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
        throw classifyFsError(error, reportTargetPath, platform);
      }

      // 检查锁文件是否已过期（例如前序进程异常崩溃）
      try {
        const stat = fs.statSync(lockPath);
        if (Date.now() - stat.mtimeMs >= lockStaleMs) {
          const observedToken = parseLockPayload(lockPath)?.token;
          if (tryReclaimStaleLock(lockPath, stat, observedToken, lockStaleMs)) {
            continue;
          }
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
          `等待目标文件操作锁超时（可能有其他编辑器窗口正在同步样式）：${reportTargetPath}`,
          `请稍候片刻重试；若确认无其他窗口正在修改样式，可手动删除锁文件后重试：${lockPath}`,
          reportTargetPath,
          error,
        );
      }

      await sleepFn(LOCK_RETRY_INTERVAL_MS);
    }
  }

  try {
    return await fn();
  } finally {
    try {
      // 释放锁前核对 token 归属，防止极端情况下误删其他进程新获取的锁
      const currentPayload = parseLockPayload(lockPath);
      if (currentPayload?.token === token) {
        fs.unlinkSync(lockPath);
      }
    } catch {
      // 忽略锁释放异常
    }
  }
}

/**
 * 读取已记录的持久化注入状态（v2 归属化模型；自动兼容迁移旧版 v1 `injectedPaths` 至 `legacyPaths`）。
 */
export function readPersistedState(
  stateFilePath: string = process.env.TERIRI_STYLE_STATE_FILE?.trim() ||
    DEFAULT_STATE_FILE_PATH,
): PersistedInjectionState {
  try {
    if (!fs.existsSync(stateFilePath)) {
      return createEmptyState();
    }
    const raw = fs.readFileSync(stateFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const updatedAt =
      typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '';

    // v2 归属化结构
    if (
      parsed.version === 2 &&
      typeof parsed.owners === 'object' &&
      parsed.owners !== null &&
      !Array.isArray(parsed.owners)
    ) {
      const owners: Record<string, PersistedOwnerRecord> = {};
      for (const [ownerKey, rawRecord] of Object.entries(
        parsed.owners as Record<string, unknown>,
      )) {
        if (
          typeof rawRecord !== 'object' ||
          rawRecord === null ||
          Array.isArray(rawRecord)
        ) {
          continue;
        }
        const rec = rawRecord as Record<string, unknown>;
        const paths = Array.isArray(rec.injectedPaths)
          ? Array.from(
              new Set(
                rec.injectedPaths.filter(
                  (p): p is string => typeof p === 'string' && p.length > 0,
                ),
              ),
            )
          : [];
        if (paths.length === 0) {
          continue;
        }
        owners[ownerKey] = {
          injectedPaths: paths,
          ...(typeof rec.appRoot === 'string' && rec.appRoot.length > 0
            ? { appRoot: rec.appRoot }
            : {}),
          updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : updatedAt,
        };
      }

      const legacyPaths = Array.isArray(parsed.legacyPaths)
        ? Array.from(
            new Set(
              parsed.legacyPaths.filter(
                (p): p is string => typeof p === 'string' && p.length > 0,
              ),
            ),
          )
        : [];

      return {
        version: 2,
        owners,
        legacyPaths,
        injectedPaths: computeAllInjectedPaths(owners, legacyPaths),
        updatedAt,
      };
    }

    // 旧版 v1 扁平结构自动迁移至 legacyPaths
    const v1Paths = Array.isArray(parsed.injectedPaths)
      ? Array.from(
          new Set(
            parsed.injectedPaths.filter(
              (p): p is string => typeof p === 'string' && p.length > 0,
            ),
          ),
        )
      : [];

    return {
      version: 2,
      owners: {},
      legacyPaths: v1Paths,
      injectedPaths: [...v1Paths],
      updatedAt,
    };
  } catch {
    return createEmptyState();
  }
}

/**
 * 在独立的状态文件跨进程互斥锁下原子执行读-改-写（不与目标 HTML 锁嵌套，彻底避免循环等待）。
 * 状态文件读写失败不会阻断核心注入与还原主流程。
 */
async function updatePersistedState(
  options: FileInjectorOptions,
  updater: (state: PersistedInjectionState) => void,
): Promise<void> {
  const stateFilePath = resolveStateFilePath(options);
  try {
    fs.mkdirSync(path.dirname(stateFilePath), { recursive: true });
    await withFileLock(
      stateFilePath,
      stateFilePath,
      {
        platform: options.platform,
        lockStaleMs: options.lockStaleMs,
        lockTimeoutMs: options.lockTimeoutMs,
        sleepFn: options.sleepFn,
      },
      async () => {
        const state = readPersistedState(stateFilePath);
        updater(state);
        const nowIso = new Date().toISOString();
        const onDisk: PersistedStateOnDisk = {
          version: 2,
          owners: state.owners,
          legacyPaths: state.legacyPaths,
          updatedAt: nowIso,
        };
        await writeFileAtomic(stateFilePath, JSON.stringify(onDisk, null, 2), {
          platform: options.platform,
          sleepFn: options.sleepFn,
        });
      },
    );
  } catch {
    // 状态文件写入失败不应阻断核心注入流程
  }
}

async function recordInjectedPath(
  targetPath: string,
  options: FileInjectorOptions,
): Promise<void> {
  const ownerId = resolveOwnerId(options);
  const platform = options.platform ?? process.platform;
  const targetKey = normalizePathKey(targetPath, platform);
  const nowIso = new Date().toISOString();

  await updatePersistedState(options, (state) => {
    if (ownerId) {
      const existing = state.owners[ownerId];
      const existingPaths = existing ? existing.injectedPaths : [];
      const alreadyHas = existingPaths.some(
        (p) => normalizePathKey(p, platform) === targetKey,
      );
      const nextPaths = alreadyHas
        ? existingPaths
        : [...existingPaths, targetPath];

      state.owners[ownerId] = {
        injectedPaths: nextPaths,
        ...(options.appRoot
          ? { appRoot: options.appRoot }
          : existing?.appRoot
            ? { appRoot: existing.appRoot }
            : {}),
        updatedAt: nowIso,
      };
      // 被明确归属者认领后从旧版遗留列表移除
      state.legacyPaths = state.legacyPaths.filter(
        (p) => normalizePathKey(p, platform) !== targetKey,
      );
    } else {
      const alreadyInLegacy = state.legacyPaths.some(
        (p) => normalizePathKey(p, platform) === targetKey,
      );
      if (!alreadyInLegacy) {
        state.legacyPaths = [...state.legacyPaths, targetPath];
      }
    }
  });
}

async function forgetInjectedPath(
  targetPath: string,
  options: FileInjectorOptions,
): Promise<void> {
  const ownerId = resolveOwnerId(options);
  const platform = options.platform ?? process.platform;
  const targetKey = normalizePathKey(targetPath, platform);
  const nowIso = new Date().toISOString();

  await updatePersistedState(options, (state) => {
    if (ownerId) {
      const existing = state.owners[ownerId];
      if (existing) {
        const remaining = existing.injectedPaths.filter(
          (p) => normalizePathKey(p, platform) !== targetKey,
        );
        if (remaining.length === 0) {
          delete state.owners[ownerId];
        } else {
          state.owners[ownerId] = {
            ...existing,
            injectedPaths: remaining,
            updatedAt: nowIso,
          };
        }
      }
      state.legacyPaths = state.legacyPaths.filter(
        (p) => normalizePathKey(p, platform) !== targetKey,
      );
    } else {
      for (const [id, record] of Object.entries(state.owners)) {
        const remaining = record.injectedPaths.filter(
          (p) => normalizePathKey(p, platform) !== targetKey,
        );
        if (remaining.length === 0) {
          delete state.owners[id];
        } else if (remaining.length !== record.injectedPaths.length) {
          state.owners[id] = {
            ...record,
            injectedPaths: remaining,
            updatedAt: nowIso,
          };
        }
      }
      state.legacyPaths = state.legacyPaths.filter(
        (p) => normalizePathKey(p, platform) !== targetKey,
      );
    }
  });
}

function resolveRealTargetPath(
  targetPath: string,
  platform: NodeJS.Platform,
): string {
  try {
    return fs.realpathSync(targetPath);
  } catch (error) {
    throw classifyFsError(error, targetPath, platform);
  }
}

/**
 * 将生成的 CSS 安全注入到目标 workbench.html：
 * - 通过解析后的真实路径加同目录跨进程非阻塞文件锁，串行化多窗口并发读写；
 * - 若目标文件已注入、备份已存在且生成结果与当前文件内容完全一致，直接返回 noop 并跳过写盘；
 * - 若目标文件尚未注入（包含 VS Code 自动更新后覆盖为新纯净文件的情况），先校验内容非空再原子创建/刷新纯净备份；
 * - 若目标文件已注入但备份缺失，先剥离注入区块并校验非空后原子补建纯净备份；
 * - 原子写入新的注入区块（保留符号链接与 POSIX 权限位，Windows 瞬态重试），释放目标锁后再在独立状态锁下记录归属路径。
 */
export async function applyCssToFile(
  targetPath: string,
  css: string,
  options: FileInjectorOptions = {},
): Promise<InjectionResult> {
  const platform = options.platform ?? process.platform;
  const realTargetPath = resolveRealTargetPath(targetPath, platform);
  const backupPath = getBackupPath(realTargetPath);
  const legacyBackupPath = getBackupPath(targetPath);
  const hasDistinctLegacyBackupPath =
    normalizePathKey(legacyBackupPath, platform) !==
    normalizePathKey(backupPath, platform);

  const tryRemoveLegacyBackup = (): void => {
    if (
      hasDistinctLegacyBackupPath &&
      fs.existsSync(legacyBackupPath) &&
      normalizePathKey(legacyBackupPath, platform) !==
        normalizePathKey(backupPath, platform)
    ) {
      try {
        fs.unlinkSync(legacyBackupPath);
      } catch {
        // 旧版软链目录备份删除失败（如只读软链目录）不影响主注入流程
      }
    }
  };

  const result = await withFileLock(
    realTargetPath,
    targetPath,
    options,
    async (): Promise<InjectionResult> => {
      let originalContent: string;
      try {
        originalContent = fs.readFileSync(realTargetPath, 'utf8');
      } catch (error) {
        throw classifyFsError(error, targetPath, platform);
      }

      const alreadyPatched = isHtmlPatched(originalContent);
      const backupExists = fs.existsSync(backupPath);
      const { html: patchedHtml } = injectCssIntoHtml(originalContent, css);

      // 内容无变更且主备份已存在时短路返回，避免无意义写盘与重复触发重载提示
      if (alreadyPatched && backupExists && patchedHtml === originalContent) {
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
          // 目标文件为纯净状态（首次注入或编辑器版本升级后），在真实文件同目录原子刷新纯净备份
          await writeFileAtomic(backupPath, originalContent, {
            platform,
            renameFn: options.renameFn,
            sleepFn: options.sleepFn,
          });
          backupCreated = true;
          tryRemoveLegacyBackup();
        } else if (!backupExists) {
          // 若存在旧版软链路径遗留备份，优先兼容迁移到真实路径备份并尽力清理旧文件
          let cleanSnapshot: string | undefined;
          if (hasDistinctLegacyBackupPath && fs.existsSync(legacyBackupPath)) {
            try {
              const legacyRaw = fs.readFileSync(legacyBackupPath, 'utf8');
              const cleanedLegacy = isHtmlPatched(legacyRaw)
                ? removeCssFromHtml(legacyRaw).html
                : legacyRaw;
              if (cleanedLegacy.trim().length > 0) {
                cleanSnapshot = cleanedLegacy;
              }
            } catch {
              // 读取旧版备份失败时回退至从当前已注入文件剥离标记补建备份
            }
          }

          if (!cleanSnapshot) {
            // 已注入但备份被外部删除时，从剥离标记后的内容补建纯净备份
            cleanSnapshot = removeCssFromHtml(originalContent).html;
          }

          if (cleanSnapshot.trim().length === 0) {
            throw new InjectorError(
              'IO_ERROR',
              `剥离注入区块后内容为空，已中止补建备份：${targetPath}`,
              '请检查目标 workbench.html 文件内容是否完整。',
              targetPath,
            );
          }
          await writeFileAtomic(backupPath, cleanSnapshot, {
            platform,
            renameFn: options.renameFn,
            sleepFn: options.sleepFn,
          });
          backupCreated = true;
          tryRemoveLegacyBackup();
        }
      } catch (error) {
        // 传入已存在的 targetPath，避免权限修复命令指向尚未创建的 .teriri-backup 或临时文件
        throw classifyFsError(error, targetPath, platform);
      }

      try {
        await writeFileAtomic(targetPath, patchedHtml, {
          platform,
          renameFn: options.renameFn,
          sleepFn: options.sleepFn,
        });
      } catch (error) {
        throw classifyFsError(error, targetPath, platform);
      }

      return {
        action: alreadyPatched ? 'updated' : 'injected',
        targetPath,
        backupPath,
        backupCreated,
      };
    },
  );

  // 目标文件锁释放后再获取状态文件独立锁，彻底消除跨锁嵌套与循环等待风险
  await recordInjectedPath(targetPath, options);
  return result;
}

/**
 * 将目标 workbench.html 还原为注入前的原始状态，并清理备份文件。
 * - 通过解析后的真实路径加同目录跨进程非阻塞文件锁串行化多窗口并发读写；
 * - 主备份路径基于真实目标路径（getBackupPath(realTargetPath)），同时兼容读取与清理旧版软链路径备份；
 * - 还原前先校验目标文件是否仍含有效注入标记：若目标文件已为纯净状态（如 VS Code 自动升级覆盖后的新版文件），
 *   禁止用陈旧备份覆写目标文件，仅清理陈旧备份与持久化路径记录并返回 noop；
 * - 若目标文件仍处于已注入状态，优先从非空有效备份原子还原；若备份缺失或内容为空（如异常截断导致的损坏备份），
 *   先尽力清理损坏备份并回退到通过起止注释标记彻底清除注入区块的安全还原路径。
 */
export async function restoreFile(
  targetPath: string,
  options: InternalFileInjectorOptions = {},
): Promise<InjectionResult> {
  const platform = options.platform ?? process.platform;
  const realTargetPath = resolveRealTargetPath(targetPath, platform);
  const backupPath = getBackupPath(realTargetPath);
  const legacyBackupPath = getBackupPath(targetPath);
  const hasDistinctLegacyBackupPath =
    normalizePathKey(legacyBackupPath, platform) !==
    normalizePathKey(backupPath, platform);

  const cleanupBackupFiles = (): void => {
    if (fs.existsSync(backupPath)) {
      try {
        fs.unlinkSync(backupPath);
      } catch {
        // 备份删除失败不影响主文件已还原的结果
      }
    }
    if (hasDistinctLegacyBackupPath && fs.existsSync(legacyBackupPath)) {
      try {
        fs.unlinkSync(legacyBackupPath);
      } catch {
        // 旧版遗留备份删除失败（如只读软链目录）不影响主文件已还原的结果
      }
    }
  };

  const result = await withFileLock(
    realTargetPath,
    targetPath,
    options,
    async (): Promise<InjectionResult> => {
      let currentContent: string;
      try {
        currentContent = fs.readFileSync(realTargetPath, 'utf8');
      } catch (error) {
        throw classifyFsError(error, targetPath, platform);
      }

      // 目标文件已是纯净状态（例如编辑器自动升级替换后的新版文件），禁止用旧备份覆写
      if (!isHtmlPatched(currentContent)) {
        cleanupBackupFiles();
        return {
          action: 'noop',
          targetPath,
          backupPath,
          backupCreated: false,
        };
      }

      // 优先读取真实路径主备份，其次兼容读取旧版 targetPath 备份
      const candidateBackupPaths = hasDistinctLegacyBackupPath
        ? [backupPath, legacyBackupPath]
        : [backupPath];

      for (const candidateBackupPath of candidateBackupPaths) {
        if (!fs.existsSync(candidateBackupPath)) {
          continue;
        }

        let backupContent: string;
        try {
          backupContent = fs.readFileSync(candidateBackupPath, 'utf8');
        } catch (error) {
          if (candidateBackupPath === backupPath) {
            throw classifyFsError(error, candidateBackupPath, platform);
          }
          // 旧版遗留备份读取失败时继续尝试回退策略
          continue;
        }

        // 兜底确保备份内容中不含残留注入标记
        const cleanContent = isHtmlPatched(backupContent)
          ? removeCssFromHtml(backupContent).html
          : backupContent;

        if (cleanContent.trim().length > 0) {
          try {
            await writeFileAtomic(targetPath, cleanContent, {
              platform,
              renameFn: options.renameFn,
              sleepFn: options.sleepFn,
            });
          } catch (error) {
            throw classifyFsError(error, targetPath, platform);
          }

          cleanupBackupFiles();

          return {
            action: 'restored',
            targetPath,
            backupPath,
            backupCreated: false,
          };
        }

        // 备份内容为空或纯空白（如异常截断导致的损坏备份）：禁止用空内容覆写目标文件，
        // 尽力清理损坏备份后继续尝试下一候选备份或回退至注释标记剥离还原
        try {
          fs.unlinkSync(candidateBackupPath);
        } catch {
          // 损坏备份删除失败不影响后续通过注释标记安全还原主文件
        }
      }

      // 无备份文件或备份已损坏时，直接剥离当前目标文件中的注入区块
      const { html: cleanedHtml, removed } = removeCssFromHtml(currentContent);
      if (!removed) {
        cleanupBackupFiles();
        return {
          action: 'noop',
          targetPath,
          backupPath,
          backupCreated: false,
        };
      }

      try {
        await writeFileAtomic(targetPath, cleanedHtml, {
          platform,
          renameFn: options.renameFn,
          sleepFn: options.sleepFn,
        });
      } catch (error) {
        throw classifyFsError(error, targetPath, platform);
      }

      cleanupBackupFiles();

      return {
        action: 'restored',
        targetPath,
        backupPath,
        backupCreated: false,
      };
    },
  );

  if (!options.skipStateUpdate) {
    await forgetInjectedPath(targetPath, options);
  }
  return result;
}

/**
 * 清理状态文件中记录的已注入目标文件（用于扩展卸载钩子）：
 * - 当传入 `ownerId`（或设置了 `TERIRI_STYLE_OWNER_ID`）时，仅还原归属当前 `ownerId` 且不再被其他活跃
 *   `ownerId` 引用的目标文件；若多编辑器共享同一自定义目标路径，仅移除当前 `ownerId` 的归属记录，直到最后
 *   一个归属者卸载时才执行磁盘还原；仅当不存在其他活跃归属者时才一并清理旧版遗留的 `legacyPaths`；
 * - 未提供 `ownerId` 时，向后兼容地清理全部已记录路径。
 */
export async function cleanupAllInjectedFiles(
  options: FileInjectorOptions = {},
): Promise<{ restored: string[]; failed: Array<{ path: string; error: string }> }> {
  const stateFilePath = resolveStateFilePath(options);
  const ownerId = resolveOwnerId(options);
  const platform = options.platform ?? process.platform;
  const state = readPersistedState(stateFilePath);

  const restored: string[] = [];
  const failed: Array<{ path: string; error: string }> = [];

  if (ownerId) {
    const ownerRecord = state.owners[ownerId];
    const otherOwnerEntries = Object.entries(state.owners).filter(
      ([id]) => id !== ownerId,
    );
    const pathsReferencedByOthers = new Set<string>();
    for (const [, record] of otherOwnerEntries) {
      for (const p of record.injectedPaths) {
        pathsReferencedByOthers.add(normalizePathKey(p, platform));
      }
    }

    const ownerPaths = ownerRecord ? [...ownerRecord.injectedPaths] : [];
    const sharedWithOthersKeys = new Set<string>();
    const pathsToRestore: string[] = [];
    const queuedKeys = new Set<string>();

    for (const targetPath of ownerPaths) {
      const key = normalizePathKey(targetPath, platform);
      if (pathsReferencedByOthers.has(key)) {
        sharedWithOthersKeys.add(key);
      } else if (!queuedKeys.has(key)) {
        queuedKeys.add(key);
        pathsToRestore.push(targetPath);
      }
    }

    // 仅当不存在其他活跃编辑器归属者时，才按需清理旧版 v1 遗留路径
    const shouldCleanupLegacy = otherOwnerEntries.length === 0;
    if (shouldCleanupLegacy) {
      for (const legacyPath of state.legacyPaths) {
        const key = normalizePathKey(legacyPath, platform);
        if (!queuedKeys.has(key)) {
          queuedKeys.add(key);
          pathsToRestore.push(legacyPath);
        }
      }
    }

    const cleanedKeys = new Set<string>(sharedWithOthersKeys);

    for (const targetPath of pathsToRestore) {
      const key = normalizePathKey(targetPath, platform);
      if (!fs.existsSync(targetPath)) {
        cleanedKeys.add(key);
        continue;
      }
      try {
        const result = await restoreFile(targetPath, {
          ...options,
          skipStateUpdate: true,
        });
        if (result.action === 'restored') {
          restored.push(targetPath);
        }
        cleanedKeys.add(key);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        failed.push({ path: targetPath, error: msg });
      }
    }

    if (ownerRecord || (shouldCleanupLegacy && cleanedKeys.size > 0)) {
      const nowIso = new Date().toISOString();
      await updatePersistedState(options, (currentState) => {
        const currentOwner = currentState.owners[ownerId];
        if (currentOwner) {
          const remaining = currentOwner.injectedPaths.filter(
            (p) => !cleanedKeys.has(normalizePathKey(p, platform)),
          );
          if (remaining.length === 0) {
            delete currentState.owners[ownerId];
          } else {
            currentState.owners[ownerId] = {
              ...currentOwner,
              injectedPaths: remaining,
              updatedAt: nowIso,
            };
          }
        }
        if (shouldCleanupLegacy) {
          const stillHasOtherOwners = Object.keys(currentState.owners).some(
            (id) => id !== ownerId,
          );
          if (!stillHasOtherOwners) {
            currentState.legacyPaths = currentState.legacyPaths.filter(
              (p) => !cleanedKeys.has(normalizePathKey(p, platform)),
            );
          }
        }
      });
    }

    return { restored, failed };
  }

  // 未指定 ownerId 时，向后兼容清理全部已记录路径
  const cleanedKeys = new Set<string>();
  for (const targetPath of state.injectedPaths) {
    const key = normalizePathKey(targetPath, platform);
    if (!fs.existsSync(targetPath)) {
      cleanedKeys.add(key);
      continue;
    }
    try {
      const result = await restoreFile(targetPath, {
        ...options,
        skipStateUpdate: true,
      });
      if (result.action === 'restored') {
        restored.push(targetPath);
      }
      cleanedKeys.add(key);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      failed.push({ path: targetPath, error: msg });
    }
  }

  if (cleanedKeys.size > 0) {
    const nowIso = new Date().toISOString();
    await updatePersistedState(options, (currentState) => {
      for (const [id, record] of Object.entries(currentState.owners)) {
        const remaining = record.injectedPaths.filter(
          (p) => !cleanedKeys.has(normalizePathKey(p, platform)),
        );
        if (remaining.length === 0) {
          delete currentState.owners[id];
        } else if (remaining.length !== record.injectedPaths.length) {
          currentState.owners[id] = {
            ...record,
            injectedPaths: remaining,
            updatedAt: nowIso,
          };
        }
      }
      currentState.legacyPaths = currentState.legacyPaths.filter(
        (p) => !cleanedKeys.has(normalizePathKey(p, platform)),
      );
    });
  }

  return { restored, failed };
}
