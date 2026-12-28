import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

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
    `静态检查通过：已校验 ${tsFiles.length} 个 TypeScript 文件、零遗留废弃 CSS 资产与 package.json 配置规范。`,
  );
}

main();
