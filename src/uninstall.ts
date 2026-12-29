import * as path from 'path';
import {
  cleanupAllInjectedFiles,
  deriveOwnerIdFromExtensionPath,
  FileInjectorOptions,
} from './injector/fileInjector';

/**
 * VS Code 扩展卸载钩子（由 package.json 中的 scripts["vscode:uninstall"] 调用）。
 * 基于当前扩展根目录（或环境变量 TERIRI_STYLE_OWNER_ID）推导归属标识，
 * 仅还原归属当前编辑器且不再被其他活跃编辑器引用的 workbench.html 与备份。
 */
async function runUninstallCleanup(): Promise<void> {
  const customStatePath = process.env.TERIRI_STYLE_STATE_FILE?.trim();
  const customOwnerId = process.env.TERIRI_STYLE_OWNER_ID?.trim();
  const extensionRoot = path.resolve(__dirname, '..');
  const ownerId =
    customOwnerId || deriveOwnerIdFromExtensionPath(extensionRoot);

  const options: FileInjectorOptions = {
    ownerId,
    ...(customStatePath ? { stateFilePath: customStatePath } : {}),
  };

  const result = await cleanupAllInjectedFiles(options);

  if (result.restored.length > 0) {
    console.log(
      `[Teriri Custom Style] 卸载清理完成，已还原 ${result.restored.length} 个文件。`,
    );
  }

  if (result.failed.length > 0) {
    for (const item of result.failed) {
      console.error(
        `[Teriri Custom Style] 卸载清理失败（${item.path}）：${item.error}`,
      );
    }
  }
}

void runUninstallCleanup().catch((error) => {
  const msg = error instanceof Error ? error.message : String(error);
  console.error(`[Teriri Custom Style] 卸载清理发生未预期异常：${msg}`);
});
