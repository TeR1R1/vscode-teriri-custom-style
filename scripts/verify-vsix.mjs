import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const REQUIRED_ENTRIES = [
  'extension/dist/extension.js',
  'extension/dist/uninstall.js',
  'extension/Style/Active/index.css',
  'extension/Animate/Tabs/index-flip.css',
  'extension/Animate/Tabs/index-scale.css',
  'extension/Animate/Tabs/index-slide.css',
  'extension/Animate/Active/index.css',
  'extension/Animate/Scrolling/index.css',
  'extension/Animate/Misc/index.css',
];

const FORBIDDEN_EXACT_ENTRIES = [
  'extension/Style/teriri-style.css',
  'extension/Animate/teriri-animate.css',
];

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

function resolveVsixPath() {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
  );
  const expectedPath = path.join(repoRoot, `${pkg.name}-${pkg.version}.vsix`);
  if (fs.existsSync(expectedPath)) {
    return expectedPath;
  }

  const candidates = fs
    .readdirSync(repoRoot)
    .filter((f) => f.endsWith('.vsix'))
    .map((f) => path.join(repoRoot, f));

  if (candidates.length === 0) {
    throw new Error(
      `未在仓库根目录找到 .vsix 安装包（期望文件：${path.basename(expectedPath)}），请先执行 npm run package。`,
    );
  }

  candidates.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return candidates[0];
}

function main() {
  const vsixPath = resolveVsixPath();
  const buffer = fs.readFileSync(vsixPath);
  const entries = readZipEntries(buffer);
  const errors = [];

  for (const required of REQUIRED_ENTRIES) {
    if (!entries.has(required)) {
      errors.push(`缺失必需产物或运行时资产：${required}`);
    }
  }

  for (const forbidden of FORBIDDEN_EXACT_ENTRIES) {
    if (entries.has(forbidden)) {
      errors.push(`包含不应打包的旧单体文件：${forbidden}`);
    }
  }

  for (const name of entries.keys()) {
    if (name.endsWith('.map')) {
      errors.push(`包含不应打包的 sourcemap 文件：${name}`);
    }
    if (name.startsWith('extension/scripts/')) {
      errors.push(`包含不应打包的开发脚本文件：${name}`);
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
