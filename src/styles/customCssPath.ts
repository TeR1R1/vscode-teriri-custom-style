import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/** 外部自定义 CSS 路径校验失败原因码 */
export type CustomCssPathErrorCode =
  | 'EMPTY'
  | 'RELATIVE_PATH'
  | 'IS_DIRECTORY'
  | 'NOT_FILE'
  | 'NOT_FOUND'
  | 'UNREADABLE'
  | 'STAT_ERROR';

/** 外部自定义 CSS 路径解析与校验结果 */
export interface CustomCssPathResolution {
  /** 路径是否通过格式与目标类型校验（文件暂不存在时对于监听场景仍可视为格式合法） */
  readonly ok: boolean;
  /** 原始路径（已去除首尾空白） */
  readonly rawPath: string;
  /** 展开主目录并规范化后的绝对路径（相对路径或空路径时为 undefined） */
  readonly resolvedPath?: string;
  /** 解析符号链接后的真实目标文件路径（若文件或父目录存在且可解析） */
  readonly realTargetPath?: string;
  /** 目标文件当前是否存在 */
  readonly exists: boolean;
  /** 目标文件当前是否可读 */
  readonly readable: boolean;
  /** 校验失败或不可读时的错误码 */
  readonly errorCode?: CustomCssPathErrorCode;
  /** 面向用户的中文错误或告警说明 */
  readonly errorMessage?: string;
}

/** 判断路径是否以 ~ 或 ~/ / ~\ 开头 */
export function isHomeRelativePath(filePath: string): boolean {
  return (
    filePath === '~' ||
    filePath.startsWith('~/') ||
    filePath.startsWith('~\\')
  );
}

/** 展开以 ~ 开头的用户主目录路径 */
export function expandHomePath(filePath: string): string {
  if (filePath === '~') {
    return os.homedir();
  }
  if (filePath.startsWith('~/') || filePath.startsWith('~\\')) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

/**
 * 统一解析并校验外部自定义 CSS 文件路径：
 * 1. 仅允许绝对路径或以 ~/ 开头的用户主目录路径，拒绝依赖不可预测 process.cwd() 的相对路径；
 * 2. 通过 fs.statSync 拦截目录路径与非常规文件，防止读取时抛出原始 EISDIR 异常；
 * 3. 通过 fs.realpathSync 解析符号链接真实目标路径（文件尚未创建时尝试解析真实父目录）；
 * 4. 检测目标文件的存在性与可读性，返回结构化结果与清晰中文说明。
 */
export function resolveAndValidateCustomCssPath(
  rawInput: string | undefined,
): CustomCssPathResolution {
  const rawPath = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!rawPath) {
    return {
      ok: false,
      rawPath: '',
      exists: false,
      readable: false,
      errorCode: 'EMPTY',
      errorMessage: '未配置外部自定义 CSS 路径。',
    };
  }

  const homeRelative = isHomeRelativePath(rawPath);
  if (!homeRelative && !path.isAbsolute(rawPath)) {
    return {
      ok: false,
      rawPath,
      exists: false,
      readable: false,
      errorCode: 'RELATIVE_PATH',
      errorMessage: `外部自定义 CSS 路径必须为绝对路径或以 ~/ 开头的用户目录路径（当前配置：${rawPath}）。`,
    };
  }

  const resolvedPath = path.resolve(expandHomePath(rawPath));

  try {
    const stat = fs.statSync(resolvedPath);
    if (stat.isDirectory()) {
      return {
        ok: false,
        rawPath,
        resolvedPath,
        exists: true,
        readable: false,
        errorCode: 'IS_DIRECTORY',
        errorMessage: `外部自定义 CSS 路径指向了目录而非文件（${resolvedPath}），请指定具体的 .css 文件路径。`,
      };
    }

    if (!stat.isFile()) {
      return {
        ok: false,
        rawPath,
        resolvedPath,
        exists: true,
        readable: false,
        errorCode: 'NOT_FILE',
        errorMessage: `外部自定义 CSS 路径不是可读取的常规文件（${resolvedPath}）。`,
      };
    }

    let realTargetPath = resolvedPath;
    try {
      realTargetPath = fs.realpathSync(resolvedPath);
    } catch {
      realTargetPath = resolvedPath;
    }

    try {
      fs.accessSync(realTargetPath, fs.constants.R_OK);
      return {
        ok: true,
        rawPath,
        resolvedPath,
        realTargetPath,
        exists: true,
        readable: true,
      };
    } catch (accessErr) {
      const reason =
        accessErr instanceof Error ? accessErr.message : String(accessErr);
      return {
        ok: true,
        rawPath,
        resolvedPath,
        realTargetPath,
        exists: true,
        readable: false,
        errorCode: 'UNREADABLE',
        errorMessage: `外部自定义 CSS 文件无读取权限（${resolvedPath}）：${reason}`,
      };
    }
  } catch (err) {
    const errno = err as NodeJS.ErrnoException;
    const realTargetPath = resolveFallbackRealPath(resolvedPath);

    if (errno && errno.code === 'ENOENT') {
      return {
        ok: true,
        rawPath,
        resolvedPath,
        realTargetPath,
        exists: false,
        readable: false,
        errorCode: 'NOT_FOUND',
        errorMessage: `未能读取外部自定义 CSS 文件（${resolvedPath}）：目标文件不存在。`,
      };
    }

    if (errno && (errno.code === 'EACCES' || errno.code === 'EPERM')) {
      return {
        ok: true,
        rawPath,
        resolvedPath,
        realTargetPath,
        exists: false,
        readable: false,
        errorCode: 'UNREADABLE',
        errorMessage: `无权访问外部自定义 CSS 路径（${resolvedPath}）：${errno.message}`,
      };
    }

    const reason = err instanceof Error ? err.message : String(err);
    return {
      ok: true,
      rawPath,
      resolvedPath,
      realTargetPath,
      exists: false,
      readable: false,
      errorCode: 'STAT_ERROR',
      errorMessage: `检查外部自定义 CSS 路径时发生异常（${resolvedPath}）：${reason}`,
    };
  }
}

/**
 * 当目标文件尚未创建时，尝试解析其父目录的真实路径并拼接文件名，
 * 以便符号链接父目录场景下监听器仍能挂载到真实目录。
 */
function resolveFallbackRealPath(resolvedPath: string): string {
  const parentDir = path.dirname(resolvedPath);
  const fileName = path.basename(resolvedPath);
  try {
    const realParent = fs.realpathSync(parentDir);
    return path.join(realParent, fileName);
  } catch {
    return resolvedPath;
  }
}
