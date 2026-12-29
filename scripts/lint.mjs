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

function collectTsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * 去除外层括号表达式，避免 (console).log() 或 (console.log)() 绕过 AST 检测。
 */
function unwrapParenthesizedExpression(expr) {
  let current = expr;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

/**
 * 判断调用表达式是否为 console.log(...) 或 console['log'](...)。
 */
function isConsoleLogCall(node) {
  if (!ts.isCallExpression(node)) {
    return false;
  }

  const callee = unwrapParenthesizedExpression(node.expression);

  if (ts.isPropertyAccessExpression(callee)) {
    const target = unwrapParenthesizedExpression(callee.expression);
    return (
      ts.isIdentifier(target) &&
      target.text === 'console' &&
      callee.name.text === 'log'
    );
  }

  if (ts.isElementAccessExpression(callee)) {
    const target = unwrapParenthesizedExpression(callee.expression);
    const arg = callee.argumentExpression;
    const isLogKey =
      arg !== undefined &&
      (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) &&
      arg.text === 'log';
    return ts.isIdentifier(target) && target.text === 'console' && isLogKey;
  }

  return false;
}

/**
 * 基于 TypeScript Compiler API（AST）扫描单个 TypeScript 源码文本中的规范违规项。
 *
 * @param {string} sourceCode 源码内容
 * @param {string} relPath 相对仓库根目录路径（使用 POSIX 斜杠）
 * @returns {string[]} 错误描述列表
 */
export function lintTypeScriptSource(sourceCode, relPath) {
  const normalizedPath = relPath.replace(/\\/g, '/');
  const sourceFile = ts.createSourceFile(
    normalizedPath,
    sourceCode,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const errors = [];
  const checkConsoleLog =
    normalizedPath.startsWith('src/') && normalizedPath !== 'src/uninstall.ts';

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
    } else if (node.kind === ts.SyntaxKind.AnyKeyword) {
      errors.push(
        `${normalizedPath}:${getLineNumber(node)} 禁止使用宽泛的 any 类型断言或标注`,
      );
    } else if (checkConsoleLog && isConsoleLogCall(node)) {
      errors.push(
        `${normalizedPath}:${getLineNumber(node)} 扩展运行时代码禁止遗留 console.log`,
      );
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return errors;
}

function main() {
  const errors = [];

  // 1. 基于 TypeScript AST 检查源码与测试基础规范
  const tsFiles = [
    ...collectTsFiles(path.join(repoRoot, 'src')),
    ...collectTsFiles(path.join(repoRoot, 'test')),
  ];

  for (const filePath of tsFiles) {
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
    `静态检查通过：已校验 ${tsFiles.length} 个 TypeScript 文件（AST）、零遗留废弃 CSS 资产与 package.json 配置规范。`,
  );
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  main();
}
