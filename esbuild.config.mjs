import * as fs from 'fs';
import * as esbuild from 'esbuild';

const isWatch = process.argv.includes('--watch');
const isProduction =
  process.argv.includes('--production') || process.env.NODE_ENV === 'production';

/** @type {import('esbuild').BuildOptions} */
const sharedOptions = {
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  sourcemap: !isProduction,
  minify: isProduction,
  logLevel: 'info',
};

const extensionOptions = {
  ...sharedOptions,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  external: ['vscode'],
};

const uninstallOptions = {
  ...sharedOptions,
  entryPoints: ['src/uninstall.ts'],
  outfile: 'dist/uninstall.js',
};

async function main() {
  if (isWatch) {
    const [extCtx, uninstallCtx] = await Promise.all([
      esbuild.context(extensionOptions),
      esbuild.context(uninstallOptions),
    ]);
    await Promise.all([extCtx.watch(), uninstallCtx.watch()]);
    console.log('正在监听文件变更并自动重新构建...');
  } else {
    if (isProduction) {
      // 生产构建前清理 dist/，避免历史开发构建残留的 .map 等文件混入 VSIX 包
      fs.rmSync('dist', { recursive: true, force: true });
    }
    await Promise.all([
      esbuild.build(extensionOptions),
      esbuild.build(uninstallOptions),
    ]);
  }
}

main().catch((err) => {
  console.error('构建失败：', err);
  process.exit(1);
});
