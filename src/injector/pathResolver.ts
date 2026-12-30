import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { InjectorError } from './errors';

/** 相对于 VS Code appRoot 的常见 workbench HTML 入口路径（VS Code 1.102+ electron-browser 优先） */
export const WORKBENCH_RELATIVE_PATHS = [
  'out/vs/code/electron-browser/workbench/workbench.esm.html',
  'out/vs/code/electron-browser/workbench/workbench.html',
  'out/vs/code/electron-sandbox/workbench/workbench.esm.html',
  'out/vs/code/electron-sandbox/workbench/workbench.html',
] as const;

/** 相对于安装根目录可能存在的 appRoot 子路径 */
const APP_ROOT_SUBPATHS = [
  '',
  'resources/app',
  'Contents/Resources/app',
] as const;

export interface PathResolverOptions {
  /** 用户在配置中手动指定的路径（可指向 workbench.html 文件或安装目录） */
  customPath?: string;
  /** 当前运行实例的 vscode.env.appRoot */
  appRoot?: string;
  /** 当显式传入非空 appRoot 但未命中时，是否允许回退扫描系统标准安装目录（默认 false，防止跨编辑器误改） */
  allowSystemScanFallback?: boolean;
  /** 目标操作系统（默认 process.platform，便于单元测试注入） */
  platform?: NodeJS.Platform;
  /** 环境变量（默认 process.env） */
  env?: NodeJS.ProcessEnv;
  /** 用户主目录（默认 os.homedir()） */
  homeDir?: string;
  /** 自定义路径存在性检测函数（便于单元测试 mock） */
  existsSync?: (target: string) => boolean;
  /** 自定义路径状态检测函数（便于单元测试 mock） */
  isDirectory?: (target: string) => boolean;
}

export interface ResolvedWorkbenchPath {
  /** 解析出的 workbench.html 绝对路径 */
  workbenchHtmlPath: string;
  /** 解析来源：用户手动指定 / 当前实例 appRoot / 系统标准路径探测 */
  source: 'custom' | 'appRoot' | 'systemScan';
}

function defaultIsDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function expandHome(
  inputPath: string,
  homeDir: string,
  pathModule: typeof path.posix | typeof path.win32 = path,
): string {
  if (inputPath === '~') {
    return homeDir;
  }
  if (inputPath.startsWith('~/') || inputPath.startsWith('~\\')) {
    return pathModule.join(homeDir, inputPath.slice(2));
  }
  return inputPath;
}

/** 判断路径中是否包含父目录穿越段（..） */
function hasPathTraversalSegment(inputPath: string): boolean {
  return inputPath.split(/[\\/]+/).some((segment) => segment === '..');
}

/** 判断普通文件路径扩展名是否为 .html 或 .htm（不区分大小写） */
function isHtmlFilePath(
  filePath: string,
  pathModule: typeof path.posix | typeof path.win32,
): boolean {
  const ext = pathModule.extname(filePath).toLowerCase();
  return ext === '.html' || ext === '.htm';
}

/**
 * 给定一个候选安装根目录或 appRoot，枚举所有可能的 workbench.html 路径。
 */
export function expandAppRootCandidates(
  rootDir: string,
  pathModule: typeof path.posix | typeof path.win32 = path,
): string[] {
  const results: string[] = [];
  for (const sub of APP_ROOT_SUBPATHS) {
    const base = sub ? pathModule.join(rootDir, sub) : rootDir;
    for (const rel of WORKBENCH_RELATIVE_PATHS) {
      results.push(pathModule.join(base, rel));
    }
  }
  return results;
}

/**
 * 生成各操作系统常见 VS Code / Insiders / VSCodium / Cursor / Windsurf 安装根目录列表。
 */
export function getStandardInstallRoots(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir(),
): string[] {
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.win32.join(homeDir, 'AppData', 'Local');
    const programFiles = env.PROGRAMFILES || 'C:\\Program Files';
    const programFilesX86 = env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';

    const editions = [
      'Microsoft VS Code',
      'Microsoft VS Code Insiders',
      'VSCodium',
      'Cursor',
      'Windsurf',
    ];

    const roots: string[] = [];
    for (const edition of editions) {
      roots.push(path.win32.join(localAppData, 'Programs', edition));
      roots.push(path.win32.join(programFiles, edition));
      roots.push(path.win32.join(programFilesX86, edition));
    }
    return roots;
  }

  if (platform === 'darwin') {
    const appNames = [
      'Visual Studio Code.app',
      'Visual Studio Code - Insiders.app',
      'VSCodium.app',
      'Cursor.app',
      'Windsurf.app',
    ];
    const roots: string[] = [];
    for (const appName of appNames) {
      roots.push(path.posix.join('/Applications', appName));
      roots.push(path.posix.join(homeDir, 'Applications', appName));
    }
    return roots;
  }

  // Linux 常见发行版安装路径
  return [
    '/usr/share/code',
    '/usr/share/code-insiders',
    '/usr/share/codium',
    '/usr/share/cursor',
    '/usr/share/windsurf',
    '/opt/visual-studio-code',
    '/opt/visual-studio-code-insiders',
    '/opt/vscodium',
    '/opt/cursor',
    '/opt/windsurf',
    '/snap/code/current/usr/share/code',
    '/snap/code-insiders/current/usr/share/code-insiders',
    '/var/lib/flatpak/app/com.visualstudio.code/current/active/files/extra/vscode',
    path.posix.join(homeDir, '.local/share/code'),
    path.posix.join(homeDir, '.local/share/codium'),
    path.posix.join(homeDir, '.local/share/windsurf'),
  ];
}

/**
 * 解析目标 workbench.html 文件路径：
 * 1. 优先使用用户手动配置的 customPath（展开 ~ 后须为绝对路径、禁止 .. 穿越；普通文件须为 .html/.htm，目录按候选列表查找）；
 * 2. 其次探测当前 VS Code 实例的 appRoot（若 appRoot 非空但未命中，默认禁止静默回退 systemScan 以防误改其他编辑器）；
 * 3. 仅当 appRoot 为空或显式设置 allowSystemScanFallback: true 时，按操作系统扫描常见发行版标准安装路径。
 */
export function resolveWorkbenchHtmlPath(
  options: PathResolverOptions = {},
): ResolvedWorkbenchPath {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os.homedir();
  const existsSync = options.existsSync ?? fs.existsSync;
  const isDirectory = options.isDirectory ?? defaultIsDirectory;
  const pathMod = platform === 'win32' ? path.win32 : path.posix;

  // 1. 用户手动指定路径
  const trimmedCustom = options.customPath?.trim();
  if (trimmedCustom) {
    if (hasPathTraversalSegment(trimmedCustom)) {
      throw new InjectorError(
        'CUSTOM_PATH_INVALID',
        `手动指定的路径包含非法目录穿越段（..）：${trimmedCustom}`,
        '请在设置项 teririStyle.workbenchHtmlPath 中填写不含“..”的规范绝对路径（支持以 ~/ 开头）并指向有效的 workbench.html / workbench.esm.html 文件或安装根目录。',
        trimmedCustom,
      );
    }

    const expanded = expandHome(trimmedCustom, homeDir, pathMod);
    if (!pathMod.isAbsolute(expanded)) {
      throw new InjectorError(
        'CUSTOM_PATH_INVALID',
        `手动指定的路径必须为绝对路径（或以 ~/ 开头的用户目录路径）：${trimmedCustom}`,
        '请在设置项 teririStyle.workbenchHtmlPath 中填写完整的绝对路径（例如 /usr/share/code 或 C:\\Program Files\\Microsoft VS Code），或清空该项以启用自动探测。',
        trimmedCustom,
      );
    }

    if (existsSync(expanded) && !isDirectory(expanded)) {
      if (!isHtmlFilePath(expanded, pathMod)) {
        throw new InjectorError(
          'CUSTOM_PATH_INVALID',
          `手动指定的文件不是有效的 HTML 文件（须以 .html 或 .htm 结尾）：${trimmedCustom}`,
          '请确认设置项 teririStyle.workbenchHtmlPath 指向 workbench.html / workbench.esm.html 文件或编辑器安装根目录，避免指向非 HTML 文件。',
          trimmedCustom,
        );
      }
      return { workbenchHtmlPath: expanded, source: 'custom' };
    }
    if (existsSync(expanded) && isDirectory(expanded)) {
      const candidates = expandAppRootCandidates(expanded, pathMod);
      for (const candidate of candidates) {
        if (existsSync(candidate) && !isDirectory(candidate)) {
          return { workbenchHtmlPath: candidate, source: 'custom' };
        }
      }
    }
    throw new InjectorError(
      'CUSTOM_PATH_INVALID',
      `手动指定的路径无效或未找到 workbench.html：${trimmedCustom}`,
      '请确认设置项 teririStyle.workbenchHtmlPath 指向有效的 workbench.html / workbench.esm.html 文件或 VS Code 安装根目录，或清空该项以启用自动探测。',
      trimmedCustom,
    );
  }

  // 2. 当前运行实例的 appRoot
  const trimmedAppRoot = options.appRoot?.trim();
  if (trimmedAppRoot) {
    const candidates = expandAppRootCandidates(trimmedAppRoot, pathMod);
    for (const candidate of candidates) {
      if (existsSync(candidate) && !isDirectory(candidate)) {
        return { workbenchHtmlPath: candidate, source: 'appRoot' };
      }
    }
    if (!options.allowSystemScanFallback) {
      throw new InjectorError(
        'TARGET_NOT_FOUND',
        `未能从当前编辑器安装目录（${trimmedAppRoot}）定位到 workbench.html 入口文件，已禁止跨编辑器自动扫描回退。`,
        '请确认当前编辑器安装完整性，或在设置项 teririStyle.workbenchHtmlPath 中手动指定目标 workbench.html / workbench.esm.html 文件或安装根目录。',
        trimmedAppRoot,
      );
    }
  }

  // 3. 操作系统常见发行版安装路径扫描（仅当 appRoot 为空或显式允许回退时执行）
  const standardRoots = getStandardInstallRoots(platform, env, homeDir);
  for (const root of standardRoots) {
    const candidates = expandAppRootCandidates(root, pathMod);
    for (const candidate of candidates) {
      if (existsSync(candidate) && !isDirectory(candidate)) {
        return { workbenchHtmlPath: candidate, source: 'systemScan' };
      }
    }
  }

  throw new InjectorError(
    'TARGET_NOT_FOUND',
    '未能自动定位到 VS Code 的 workbench.html 入口文件。',
    '如果您使用的是便携版、自定义安装目录或非标准分支编辑器，请在设置项 teririStyle.workbenchHtmlPath 中手动指定安装目录或 workbench.html 的完整路径。',
  );
}
