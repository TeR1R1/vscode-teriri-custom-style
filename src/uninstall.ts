import { cleanupAllInjectedFiles } from './injector/fileInjector';

/**
 * VS Code 扩展卸载钩子（由 package.json 中的 scripts["vscode:uninstall"] 调用）。
 * 安全清理所有已记录的 workbench.html 注入内容并还原备份。
 */
function runUninstallCleanup(): void {
  const customStatePath = process.env.TERIRI_STYLE_STATE_FILE;
  const result = cleanupAllInjectedFiles(
    customStatePath ? { stateFilePath: customStatePath } : undefined,
  );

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

runUninstallCleanup();
