import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const REQUIRED_ENTRIES = [
  'extension/package.json',
  'extension/assets/icon.png',
  'extension/dist/extension.js',
  'extension/dist/uninstall.js',
];

const REQUIRED_DOC_RULES = [
  { label: 'extension/README.md', pattern: /^extension\/readme\.md$/i },
  { label: 'extension/LICENSE', pattern: /^extension\/license(?:\.(?:txt|md))?$/i },
  { label: 'extension/CHANGELOG.md', pattern: /^extension\/changelog\.md$/i },
];

const FORBIDDEN_PREFIX_RULES = [
  { prefix: 'extension/Style/', reason: '遗留外置样式资产' },
  { prefix: 'extension/Animate/', reason: '遗留外置样式资产' },
  { prefix: 'extension/src/', reason: '未编译源码目录' },
  { prefix: 'extension/test/', reason: '测试代码目录' },
  { prefix: 'extension/out-test/', reason: '测试编译产物目录' },
  { prefix: 'extension/scripts/', reason: '开发辅助脚本文件' },
  { prefix: 'extension/.github/', reason: 'GitHub 工作流与配置目录' },
  { prefix: 'extension/.vscode/', reason: '编辑器本地配置目录' },
  { prefix: 'extension/Preview/', reason: '预览截图目录' },
  { prefix: 'extension/node_modules/', reason: '依赖包目录' },
];

const FORBIDDEN_FILE_NAMES = new Set(['.DS_Store', 'Thumbs.db']);

/**
 * 纯 Node.js ZIP 中央目录解析器（跨平台，无需依赖外部 unzip 命令）。
 */
function readZipEntries(buffer) {
  const eocdSig = 0x06054b50;
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === eocdSig) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('无效的 VSIX / ZIP 归档：未找到中央目录结束标记（EOCD）。');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map();
  let offset = cdOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('无效的 VSIX / ZIP 归档：中央目录条目签名损坏。');
    }
    const compressionMethod = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);

    const name = buffer
      .subarray(offset + 46, offset + 46 + fileNameLength)
      .toString('utf8');

    entries.set(name, {
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  return entries;
}

function extractEntryText(buffer, entry) {
  const lhOffset = entry.localHeaderOffset;
  if (buffer.readUInt32LE(lhOffset) !== 0x04034b50) {
    throw new Error(`条目本地头签名异常：${entry.name}`);
  }
  const fileNameLength = buffer.readUInt16LE(lhOffset + 26);
  const extraLength = buffer.readUInt16LE(lhOffset + 28);
  const dataStart = lhOffset + 30 + fileNameLength + extraLength;
  const compressed = buffer.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) {
    return compressed.toString('utf8');
  }
  if (entry.compressionMethod === 8) {
    return zlib.inflateRawSync(compressed).toString('utf8');
  }
  throw new Error(
    `不支持的 ZIP 压缩算法（${entry.compressionMethod}）：${entry.name}`,
  );
}

function resolveVsixPath(cliArg) {
  if (typeof cliArg === 'string' && cliArg.trim().length > 0) {
    const explicitPath = path.resolve(process.cwd(), cliArg);
    if (!fs.existsSync(explicitPath)) {
      throw new Error(`指定的 VSIX 安装包不存在：${explicitPath}`);
    }
    return explicitPath;
  }

  const pkg = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
  );
  const expectedPath = path.join(repoRoot, `${pkg.name}-${pkg.version}.vsix`);
  if (!fs.existsSync(expectedPath)) {
    throw new Error(
      `未在仓库根目录找到当前版本 VSIX 安装包（期望文件：${path.basename(expectedPath)}），请先执行 npm run package。`,
    );
  }

  return expectedPath;
}

function main() {
  const vsixPath = resolveVsixPath(process.argv[2]);
  const buffer = fs.readFileSync(vsixPath);
  const entries = readZipEntries(buffer);
  const entryNames = [...entries.keys()];
  const errors = [];

  for (const required of REQUIRED_ENTRIES) {
    if (!entries.has(required)) {
      errors.push(`缺失必需产物或运行时资产：${required}`);
    }
  }

  for (const docRule of REQUIRED_DOC_RULES) {
    if (!entryNames.some((name) => docRule.pattern.test(name))) {
      errors.push(`缺失必需文档文件：${docRule.label}`);
    }
  }

  for (const name of entryNames) {
    for (const rule of FORBIDDEN_PREFIX_RULES) {
      if (name.startsWith(rule.prefix)) {
        errors.push(`包含不应打包的${rule.reason}：${name}`);
      }
    }
    if (name.split('/').some((segment) => FORBIDDEN_FILE_NAMES.has(segment))) {
      errors.push(`包含不应打包的操作系统元数据文件：${name}`);
    }
    if (name.endsWith('.map')) {
      errors.push(`包含不应打包的 sourcemap 文件：${name}`);
    }
  }

  for (const bundleName of [
    'extension/dist/extension.js',
    'extension/dist/uninstall.js',
  ]) {
    const entry = entries.get(bundleName);
    if (!entry) {
      continue;
    }
    const content = extractEntryText(buffer, entry);
    if (content.trim().length === 0) {
      errors.push(`构建产物为空：${bundleName}`);
    }
    if (/sourceMappingURL\s*=/.test(content)) {
      errors.push(`生产构建产物仍残留无效 sourceMappingURL 注释：${bundleName}`);
    }
    const lineCount = content.split('\n').length;
    const avgCharsPerLine = content.length / Math.max(1, lineCount);
    if (avgCharsPerLine < 120 && lineCount > 40) {
      errors.push(
        `构建产物似乎未经过生产压缩（${bundleName} 共 ${lineCount} 行，平均每行 ${Math.round(avgCharsPerLine)} 字符）`,
      );
    }
  }

  if (errors.length > 0) {
    console.error(`VSIX 产物校验失败（${path.basename(vsixPath)}）：`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `VSIX 产物校验通过：${path.basename(vsixPath)}（共 ${entries.size} 个归档条目，体积 ${(buffer.length / 1024).toFixed(1)} KB）。`,
  );
}

main();
