import * as path from 'path';

export type InjectorErrorCode =
  | 'PERMISSION_DENIED'
  | 'READ_ONLY_FS'
  | 'TARGET_NOT_FOUND'
  | 'CUSTOM_PATH_INVALID'
  | 'UNSUPPORTED_HOST'
  | 'FILE_BUSY'
  | 'IO_ERROR';

const TRANSIENT_LOCK_SYMBOL = Symbol('teriri.transientLock');

interface TransientLockMarkedError extends NodeJS.ErrnoException {
  [TRANSIENT_LOCK_SYMBOL]?: boolean;
}

/**
 * 标记该文件系统错误属于 Windows rename 重试耗尽后的瞬态文件锁定（与纯目录权限不足区分）。
 */
export function markTransientLockError<T extends object>(error: T): T {
  Object.defineProperty(error, TRANSIENT_LOCK_SYMBOL, {
    value: true,
    enumerable: false,
    configurable: true,
  });
  return error;
}

/**
 * 判断异常是否已被标记为 Windows 瞬态文件锁定错误。
 */
export function isTransientLockError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  return Boolean((error as TransientLockMarkedError)[TRANSIENT_LOCK_SYMBOL]);
}

/**
 * 样式注入引擎的结构化异常，包含明确错误码与面向用户的中文排查指引。
 */
export class InjectorError extends Error {
  public readonly code: InjectorErrorCode;
  public readonly targetPath?: string;
  public readonly guidance: string;

  constructor(
    code: InjectorErrorCode,
    message: string,
    guidance: string,
    targetPath?: string,
    cause?: unknown,
  ) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'InjectorError';
    this.code = code;
    this.targetPath = targetPath;
    this.guidance = guidance;
  }

  /** 生成适合在通知栏或日志中直接展示的完整中文提示 */
  public toUserMessage(): string {
    return `${this.message}\n解决建议：${this.guidance}`;
  }
}

/**
 * 构造浏览器 Web 宿主不支持本地注入的结构化异常。
 */
export function createUnsupportedHostError(): InjectorError {
  return new InjectorError(
    'UNSUPPORTED_HOST',
    '当前运行于浏览器 Web 宿主，不支持修改本地桌面端 workbench.html。',
    '请在本地桌面版编辑器（含通过 Remote SSH / WSL / Dev Containers 连接的本地桌面窗口）中使用样式注入功能。',
  );
}

/**
 * 根据操作系统生成针对权限不足（EACCES / EPERM）的中文修复指引。
 */
export function buildPermissionGuidance(
  targetPath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const parentDir =
    platform === 'win32'
      ? path.win32.dirname(targetPath)
      : path.posix.dirname(targetPath);

  if (platform === 'win32') {
    return (
      `请以管理员身份重新启动 VS Code 后再次执行命令；或右键打开目标文件所在目录（${parentDir}）属性，为当前用户授予“完全控制”权限（目标文件：${targetPath}）。`
    );
  }
  if (platform === 'darwin') {
    return (
      `请在终端执行以下命令为当前用户授予目标目录写入权限后重试：sudo chown -R "$(whoami)" "${parentDir}"`
    );
  }
  return (
    `请在终端执行以下命令为当前用户授予目标目录与文件写入权限后重试：sudo chown "$(whoami)" "${parentDir}" "${targetPath}" && sudo chmod u+w "${parentDir}" "${targetPath}"`
  );
}

/**
 * 将底层 Node.js 文件系统错误转换为带中文指引的 InjectorError。
 */
export function classifyFsError(
  error: unknown,
  targetPath: string,
  platform: NodeJS.Platform = process.platform,
): InjectorError {
  if (error instanceof InjectorError) {
    return error;
  }

  const errObj = error as NodeJS.ErrnoException | undefined;
  const errno = errObj?.code;

  if (errno === 'EBUSY') {
    return new InjectorError(
      'FILE_BUSY',
      `目标文件正被其他进程占用（错误码：EBUSY）：${targetPath}`,
      '请关闭可能正在读写该文件的其他编辑器窗口，或检查杀毒软件实时扫描与系统文件索引服务后稍候重试。',
      targetPath,
      error,
    );
  }

  if (errno === 'EPERM' && isTransientLockError(error)) {
    return new InjectorError(
      'FILE_BUSY',
      `目标文件在多次重试后仍被占用或拒绝替换（错误码：EPERM）：${targetPath}`,
      'Windows 平台上通常由杀毒软件实时防护、系统文件索引服务短暂锁定或目录权限不足导致；请稍候重试，若持续失败请检查安全软件拦截记录或以管理员身份重启编辑器后再试。',
      targetPath,
      error,
    );
  }

  if (errno === 'EACCES' || errno === 'EPERM') {
    return new InjectorError(
      'PERMISSION_DENIED',
      `无法修改目标文件（权限不足，错误码：${errno}）：${targetPath}`,
      buildPermissionGuidance(targetPath, platform),
      targetPath,
      error,
    );
  }

  if (errno === 'EROFS') {
    return new InjectorError(
      'READ_ONLY_FS',
      `目标文件位于只读文件系统（错误码：EROFS）：${targetPath}`,
      '当前编辑器安装目录处于只读挂载状态（如 AppImage / Snap / 只读 DMG），请将编辑器安装到可写目录或在设置项 teririStyle.workbenchHtmlPath 中指定可写路径。',
      targetPath,
      error,
    );
  }

  if (errno === 'ENOENT') {
    return new InjectorError(
      'TARGET_NOT_FOUND',
      `未找到目标文件：${targetPath}`,
      '请检查设置项 teririStyle.workbenchHtmlPath 是否正确，或留空以自动探测当前编辑器路径。',
      targetPath,
      error,
    );
  }

  const rawMsg = error instanceof Error ? error.message : String(error);
  return new InjectorError(
    'IO_ERROR',
    `读写目标文件时发生异常（${targetPath}）：${rawMsg}`,
    '请确认目标文件未被其他进程锁定且磁盘空间充足后重试。',
    targetPath,
    error,
  );
}
