import * as fs from 'fs';
import * as path from 'path';
import { BACKUP_SUFFIX, DEFAULT_STATE_FILE_PATH } from '../constants';
import { InjectionResult, PersistedInjectionState } from '../types';
import { classifyFsError } from './errors';
import {
  injectCssIntoHtml,
  isHtmlPatched,
  removeCssFromHtml,
} from './htmlPatcher';

export interface FileInjectorOptions {
  /** 持久化状态文件路径（便于单元测试隔离） */
  stateFilePath?: string;
  /** 操作系统标识（便于单元测试验证不同平台的权限指引） */
  platform?: NodeJS.Platform;
}

/** 获取指定 workbench.html 对应的备份文件路径 */
export function getBackupPath(targetPath: string): string {
  return `${targetPath}${BACKUP_SUFFIX}`;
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
    fs.writeFileSync(stateFilePath, JSON.stringify(state, null, 2), 'utf8');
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
 * - 若目标文件尚未注入（包含 VS Code 自动更新后覆盖为新纯净文件的情况），自动创建/刷新纯净备份；
 * - 若目标文件已注入但备份缺失，先剥离注入区块后补建纯净备份；
 * - 幂等写入新的注入区块并记录路径供卸载钩子使用。
 */
export function applyCssToFile(
  targetPath: string,
  css: string,
  options: FileInjectorOptions = {},
): InjectionResult {
  const platform = options.platform ?? process.platform;
  const stateFilePath = options.stateFilePath ?? DEFAULT_STATE_FILE_PATH;
  const backupPath = getBackupPath(targetPath);

  let originalContent: string;
  try {
    originalContent = fs.readFileSync(targetPath, 'utf8');
  } catch (error) {
    throw classifyFsError(error, targetPath, platform);
  }

  const alreadyPatched = isHtmlPatched(originalContent);
  let backupCreated = false;

  try {
    if (!alreadyPatched) {
      // 目标文件为纯净状态（首次注入或编辑器版本升级后），刷新纯净备份
      fs.writeFileSync(backupPath, originalContent, 'utf8');
      backupCreated = true;
    } else if (!fs.existsSync(backupPath)) {
      // 已注入但备份被外部删除时，从剥离标记后的内容补建纯净备份
      const cleanSnapshot = removeCssFromHtml(originalContent).html;
      fs.writeFileSync(backupPath, cleanSnapshot, 'utf8');
      backupCreated = true;
    }
  } catch (error) {
    throw classifyFsError(error, backupPath, platform);
  }

  const { html: patchedHtml } = injectCssIntoHtml(originalContent, css);

  try {
    fs.writeFileSync(targetPath, patchedHtml, 'utf8');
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
}

/**
 * 将目标 workbench.html 还原为注入前的原始状态，并清理备份文件。
 * - 还原前先校验目标文件是否仍含有效注入标记：若目标文件已为纯净状态（如 VS Code 自动升级覆盖后的新版文件），
 *   禁止用陈旧备份覆写目标文件，仅清理陈旧备份与持久化路径记录并返回 noop；
 * - 若目标文件仍处于已注入状态，优先从备份还原，备份缺失时通过起止注释标记彻底清除注入区块。
 */
export function restoreFile(
  targetPath: string,
  options: FileInjectorOptions = {},
): InjectionResult {
  const platform = options.platform ?? process.platform;
  const stateFilePath = options.stateFilePath ?? DEFAULT_STATE_FILE_PATH;
  const backupPath = getBackupPath(targetPath);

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

    try {
      fs.writeFileSync(targetPath, cleanContent, 'utf8');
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

  // 无备份文件时，直接剥离当前目标文件中的注入区块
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
    fs.writeFileSync(targetPath, cleanedHtml, 'utf8');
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
