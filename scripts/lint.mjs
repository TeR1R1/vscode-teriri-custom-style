import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const FORBIDDEN_LEGACY_PATHS = [
  'Style',
  'Animate',
  'src/styles/legacyAssets.ts',
];

const FORBIDDEN_CONSOLE_METHODS = new Set([
  'log',
  'debug',
  'info',
  'warn',
  'error',
  'trace',
]);

const GLOBAL_OBJECT_NAMES = new Set(['globalThis', 'window', 'self']);

function collectFilesByExtension(dir, extension) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesByExtension(fullPath, extension));
    } else if (entry.isFile() && entry.name.endsWith(extension)) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * 去除外层括号表达式，避免 (console).log()、(console.log)() 或 console[('log')]() 绕过 AST 检测。
 */
function unwrapParenthesizedExpression(expr) {
  let current = expr;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

/**
 * 提取静态字符串字面量或无插值模板字面量属性名（自动剥离括号）。
 */
function extractStaticPropertyName(expr) {
  if (expr === undefined) {
    return null;
  }
  const unwrapped = unwrapParenthesizedExpression(expr);
  if (
    ts.isStringLiteral(unwrapped) ||
    ts.isNoSubstitutionTemplateLiteral(unwrapped)
  ) {
    return unwrapped.text;
  }
  return null;
}

/**
 * 判断表达式是否指向全局 console 对象（支持 console、globalThis/window/self.console 及其方括号与括号形式）。
 */
function isConsoleObjectExpression(expr) {
  const unwrapped = unwrapParenthesizedExpression(expr);

  if (ts.isIdentifier(unwrapped)) {
    return unwrapped.text === 'console';
  }

  if (ts.isPropertyAccessExpression(unwrapped)) {
    const host = unwrapParenthesizedExpression(unwrapped.expression);
    return (
      ts.isIdentifier(host) &&
      GLOBAL_OBJECT_NAMES.has(host.text) &&
      unwrapped.name.text === 'console'
    );
  }

  if (ts.isElementAccessExpression(unwrapped)) {
    const host = unwrapParenthesizedExpression(unwrapped.expression);
    return (
      ts.isIdentifier(host) &&
      GLOBAL_OBJECT_NAMES.has(host.text) &&
      extractStaticPropertyName(unwrapped.argumentExpression) === 'console'
    );
  }

  return false;
}

/**
 * 判断属性或下标访问表达式是否访问了被禁用的 console 方法，命中时返回方法名，否则返回 null。
 */
function getForbiddenConsoleMethodAccess(expr) {
  const unwrapped = unwrapParenthesizedExpression(expr);

  if (ts.isPropertyAccessExpression(unwrapped)) {
    if (
      isConsoleObjectExpression(unwrapped.expression) &&
      FORBIDDEN_CONSOLE_METHODS.has(unwrapped.name.text)
    ) {
      return unwrapped.name.text;
    }
    return null;
  }

  if (ts.isElementAccessExpression(unwrapped)) {
    const method = extractStaticPropertyName(unwrapped.argumentExpression);
    if (
      method !== null &&
      isConsoleObjectExpression(unwrapped.expression) &&
      FORBIDDEN_CONSOLE_METHODS.has(method)
    ) {
      return method;
    }
    return null;
  }

  return null;
}

/**
 * 扫描源码中的全部单行与多行注释，检测是否包含被禁止的 @ts-ignore 指令（允许 @ts-expect-error）。
 */
function collectTsIgnoreErrors(sourceFile, sourceCode, normalizedPath) {
  const errors = [];
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    sourceFile.languageVariant,
    sourceCode,
  );

  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (
      token === ts.SyntaxKind.SingleLineCommentTrivia ||
      token === ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      const commentText = scanner.getTokenText();
      const match = /@ts-ignore\b/.exec(commentText);
      if (match) {
        const pos = scanner.getTokenPos() + match.index;
        const { line } = sourceFile.getLineAndCharacterOfPosition(pos);
        errors.push(
          `${normalizedPath}:${line + 1} 禁止使用 @ts-ignore 注释指令（请优先修复类型或改用 @ts-expect-error）`,
        );
      }
    }
    token = scanner.scan();
  }

  return errors;
}

/**
 * 基于 TypeScript Compiler API（AST）扫描单个 TypeScript / JavaScript（.mjs）源码文本中的规范违规项。
 *
 * @param {string} sourceCode 源码内容
 * @param {string} relPath 相对仓库根目录路径（使用 POSIX 斜杠）
 * @returns {string[]} 错误描述列表
 */
export function lintTypeScriptSource(sourceCode, relPath) {
  const normalizedPath = relPath.replace(/\\/g, '/');
  const isJsFile =
    normalizedPath.endsWith('.mjs') || normalizedPath.endsWith('.js');
  const sourceFile = ts.createSourceFile(
    normalizedPath,
    sourceCode,
    ts.ScriptTarget.Latest,
    true,
    isJsFile ? ts.ScriptKind.JS : ts.ScriptKind.TS,
  );
  const errors = [];
  const checkConsole =
    normalizedPath.startsWith('src/') && normalizedPath !== 'src/uninstall.ts';
  const checkTsIgnore =
    !isJsFile &&
    (normalizedPath.startsWith('src/') || normalizedPath.startsWith('test/'));

  function getLineNumber(node) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(
      node.getStart(sourceFile),
    );
    return line + 1;
  }

  function visit(node) {
    if (node.kind === ts.SyntaxKind.DebuggerStatement) {
      errors.push(
        `${normalizedPath}:${getLineNumber(node)} 禁止保留 debugger 断点语句`,
      );
    } else if (!isJsFile && node.kind === ts.SyntaxKind.AnyKeyword) {
      errors.push(
        `${normalizedPath}:${getLineNumber(node)} 禁止使用宽泛的 any 类型断言或标注`,
      );
    } else if (checkConsole) {
      if (ts.isCallExpression(node)) {
        const method = getForbiddenConsoleMethodAccess(node.expression);
        if (method !== null) {
          errors.push(
            `${normalizedPath}:${getLineNumber(node)} 扩展运行时代码禁止遗留 console.${method}`,
          );
        }
      } else if (ts.isVariableDeclaration(node) && node.initializer) {
        if (isConsoleObjectExpression(node.initializer)) {
          errors.push(
            `${normalizedPath}:${getLineNumber(node)} 扩展运行时代码禁止对 console 进行解构或别名绑定`,
          );
        } else {
          const method = getForbiddenConsoleMethodAccess(node.initializer);
          if (method !== null) {
            errors.push(
              `${normalizedPath}:${getLineNumber(node)} 扩展运行时代码禁止将 console.${method} 绑定为变量别名`,
            );
          }
        }
      } else if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ) {
        if (isConsoleObjectExpression(node.right)) {
          errors.push(
            `${normalizedPath}:${getLineNumber(node)} 扩展运行时代码禁止对 console 进行解构或别名赋值`,
          );
        } else {
          const method = getForbiddenConsoleMethodAccess(node.right);
          if (method !== null) {
            errors.push(
              `${normalizedPath}:${getLineNumber(node)} 扩展运行时代码禁止将 console.${method} 赋值给变量别名`,
            );
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  if (checkTsIgnore) {
    errors.push(...collectTsIgnoreErrors(sourceFile, sourceCode, normalizedPath));
  }

  return errors;
}

function main() {
  const errors = [];

  // 1. 基于 TypeScript AST 检查源码、测试与工程构建脚本基础规范
  const tsFiles = [
    ...collectFilesByExtension(path.join(repoRoot, 'src'), '.ts'),
    ...collectFilesByExtension(path.join(repoRoot, 'test'), '.ts'),
  ];
  const mjsFiles = [
    ...collectFilesByExtension(path.join(repoRoot, 'scripts'), '.mjs'),
  ];
  const esbuildConfigPath = path.join(repoRoot, 'esbuild.config.mjs');
  if (fs.existsSync(esbuildConfigPath)) {
    mjsFiles.push(esbuildConfigPath);
  }
  const allScannedFiles = [...tsFiles, ...mjsFiles];

  for (const filePath of allScannedFiles) {
    const relPath = path.relative(repoRoot, filePath).replace(/\\/g, '/');
    const raw = fs.readFileSync(filePath, 'utf8');
    errors.push(...lintTypeScriptSource(raw, relPath));
  }

  // 2. 检查仓库无遗留废弃 CSS 资产目录或旧正则加载器
  for (const relPath of FORBIDDEN_LEGACY_PATHS) {
    const fullPath = path.join(repoRoot, relPath);
    if (fs.existsSync(fullPath)) {
      errors.push(`不应保留已废弃的遗留样式资产或加载器：${relPath}`);
    }
  }

  // 3. 检查 package.json 配置项作用域与基本结构
  const pkgPath = path.join(repoRoot, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const groups = pkg?.contributes?.configuration;
  if (!Array.isArray(groups) || groups.length === 0) {
    errors.push('package.json 缺少 contributes.configuration 配置分组');
  } else {
    for (const group of groups) {
      for (const [key, schema] of Object.entries(group.properties ?? {})) {
        if (schema?.scope !== 'application') {
          errors.push(
            `package.json 配置项 ${key} 未声明 "scope": "application"`,
          );
        }
      }
    }
  }

  if (errors.length > 0) {
    console.error(`静态检查失败，共发现 ${errors.length} 项问题：`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `静态检查通过：已校验 ${tsFiles.length} 个 TypeScript 文件与 ${mjsFiles.length} 个 MJS 脚本（AST）、零遗留废弃 CSS 资产与 package.json 配置规范。`,
  );
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  main();
}
