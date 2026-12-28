import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const RUNTIME_CSS_FILES = [
  'Style/Active/index.css',
  'Animate/Active/index.css',
  'Animate/Misc/index.css',
  'Animate/Scrolling/index.css',
  'Animate/Tabs/index-flip.css',
  'Animate/Tabs/index-scale.css',
  'Animate/Tabs/index-slide.css',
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
 * 检查 CSS 文本的基础语法配平与常见异常（注释、引号、大括号、圆括号、非法关键字）。
 */
function checkCssSyntax(css, label) {
  const issues = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let inComment = false;
  let quoteChar = null;
  let stripped = '';

  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    const next = css[i + 1];

    if (inComment) {
      if (ch === '*' && next === '/') {
        inComment = false;
        i += 1;
      }
      continue;
    }

    if (quoteChar) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quoteChar) {
        quoteChar = null;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      inComment = true;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quoteChar = ch;
      continue;
    }

    stripped += ch;

    if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth -= 1;
      if (braceDepth < 0) {
        issues.push(`${label}：检测到多余的右大括号 "}"`);
        braceDepth = 0;
      }
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth < 0) {
        issues.push(`${label}：检测到多余的右圆括号 ")"`);
        parenDepth = 0;
      }
    }
  }

  if (inComment) {
    issues.push(`${label}：存在未闭合的 CSS 块注释 /* ... */`);
  }
  if (quoteChar) {
    issues.push(`${label}：存在未闭合的引号 ${quoteChar}`);
  }
  if (braceDepth !== 0) {
    issues.push(`${label}：大括号 "{}" 未配平（净深度 ${braceDepth}）`);
  }
  if (parenDepth !== 0) {
    issues.push(`${label}：圆括号 "()" 未配平（净深度 ${parenDepth}）`);
  }

  if (/\b(?:undefined|NaN)\b/.test(stripped)) {
    issues.push(`${label}：包含非法值 undefined 或 NaN`);
  }
  if (/<\/style/i.test(css)) {
    issues.push(`${label}：包含可能导致注入逃逸的 </style> 标签`);
  }
  if (/;\s*;/.test(stripped)) {
    issues.push(`${label}：存在连续空分号声明 ";;"`);
  }

  return issues;
}

/**
 * 去除字符串字面量与注释后检查源码中的禁用模式。
 */
function stripTsCommentsAndStrings(code) {
  let result = '';
  let inBlockComment = false;
  let inLineComment = false;
  let quote = null;

  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    const next = code[i + 1];

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      } else if (ch === '\n') {
        result += '\n';
      }
      continue;
    }

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        result += '\n';
      }
      continue;
    }

    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
      } else if (ch === '\n') {
        result += '\n';
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }

    result += ch;
  }

  return result;
}

function main() {
  const errors = [];

  // 1. 检查 TypeScript 源码与测试基础规范
  const tsFiles = [
    ...collectTsFiles(path.join(repoRoot, 'src')),
    ...collectTsFiles(path.join(repoRoot, 'test')),
  ];

  for (const filePath of tsFiles) {
    const relPath = path.relative(repoRoot, filePath).replace(/\\/g, '/');
    const raw = fs.readFileSync(filePath, 'utf8');
    const cleaned = stripTsCommentsAndStrings(raw);
    const lines = cleaned.split('\n');

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      if (/\bdebugger\b/.test(line)) {
        errors.push(`${relPath}:${lineNo} 禁止保留 debugger 断点语句`);
      }
      if (/\bas\s+any\b|:\s*any\b/.test(line)) {
        errors.push(`${relPath}:${lineNo} 禁止使用宽泛的 any 类型断言或标注`);
      }
      if (
        relPath.startsWith('src/') &&
        relPath !== 'src/uninstall.ts' &&
        /\bconsole\.log\s*\(/.test(line)
      ) {
        errors.push(`${relPath}:${lineNo} 扩展运行时代码禁止遗留 console.log`);
      }
    });
  }

  // 2. 检查运行时静态 CSS 资产语法与配平
  for (const relCss of RUNTIME_CSS_FILES) {
    const fullPath = path.join(repoRoot, relCss);
    if (!fs.existsSync(fullPath)) {
      errors.push(`缺失必需的运行时 CSS 资产：${relCss}`);
      continue;
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    errors.push(...checkCssSyntax(content, relCss));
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
    `静态检查通过：已校验 ${tsFiles.length} 个 TypeScript 文件、${RUNTIME_CSS_FILES.length} 个运行时 CSS 资产与 package.json 配置规范。`,
  );
}

main();
