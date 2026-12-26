import * as vscode from 'vscode';
import { COMMAND_IDS, CONFIG_SECTION } from '../constants';
import { parseConfig } from '../config/parser';
import { generateCss } from '../styles/generator';
import { resolveWorkbenchHtmlPath } from '../injector/pathResolver';
import { applyCssToFile, restoreFile } from '../injector/fileInjector';
import { InjectorError } from '../injector/errors';
import { ReloadStrategy, TeririStyleConfig } from '../types';

function readCurrentConfig(): TeririStyleConfig {
  const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
  return parseConfig(wsConfig);
}

function detectColorThemeKind(): 'dark' | 'light' {
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Light ||
    kind === vscode.ColorThemeKind.HighContrastLight
    ? 'light'
    : 'dark';
}

async function handleReloadStrategy(
  strategy: ReloadStrategy,
  successSummary: string,
): Promise<void> {
  if (strategy === 'auto') {
    await vscode.window.showInformationMessage(
      `${successSummary}正在自动重新加载窗口以使更改生效…`,
    );
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
    return;
  }

  if (strategy === 'none') {
    await vscode.window.showInformationMessage(
      `${successSummary}请稍后手动重新加载窗口以使更改生效。`,
    );
    return;
  }

  const reloadBtn = '立即重载窗口';
  const laterBtn = '稍后手动重载';
  const choice = await vscode.window.showInformationMessage(
    `${successSummary}需要重新加载窗口后生效。`,
    reloadBtn,
    laterBtn,
  );
  if (choice === reloadBtn) {
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
  }
}

async function reportError(error: unknown, operationName: string): Promise<void> {
  if (error instanceof InjectorError) {
    const openSettingsBtn = '打开扩展设置';
    const choice = await vscode.window.showErrorMessage(
      `Teriri 样式${operationName}失败：${error.toUserMessage()}`,
      openSettingsBtn,
    );
    if (choice === openSettingsBtn) {
      await vscode.commands.executeCommand(
        'workbench.action.openSettings',
        CONFIG_SECTION,
      );
    }
    return;
  }

  const detail = error instanceof Error ? error.message : String(error);
  await vscode.window.showErrorMessage(
    `Teriri 样式${operationName}失败：${detail}`,
  );
}

async function executeApply(
  context: vscode.ExtensionContext,
  forceEnableSetting: boolean,
): Promise<void> {
  const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
  if (forceEnableSetting && wsConfig.get<boolean>('enabled') === false) {
    await wsConfig.update('enabled', true, vscode.ConfigurationTarget.Global);
  }

  const config = readCurrentConfig();
  const resolved = resolveWorkbenchHtmlPath({
    customPath: config.workbenchHtmlPath,
    appRoot: vscode.env.appRoot,
  });

  if (!config.enabled) {
    const result = restoreFile(resolved.workbenchHtmlPath);
    if (result.action === 'noop') {
      await vscode.window.showInformationMessage(
        '全局总开关 teririStyle.enabled 当前为关闭状态，且未检测到已注入样式。',
      );
      return;
    }
    await handleReloadStrategy(
      config.reloadStrategy,
      '检测到全局总开关已关闭，已安全还原原始样式。',
    );
    return;
  }

  const generated = generateCss(config, {
    assetsRoot: context.extensionPath,
    detectedColorTheme: detectColorThemeKind(),
  });

  for (const warning of generated.warnings) {
    void vscode.window.showWarningMessage(`Teriri 样式提示：${warning}`);
  }

  const result = applyCssToFile(resolved.workbenchHtmlPath, generated.css);
  const actionLabel =
    result.action === 'injected'
      ? `已成功启用并注入样式（共启用 ${generated.enabledModules.length} 个模块）。`
      : `已成功更新样式注入（共启用 ${generated.enabledModules.length} 个模块）。`;

  await handleReloadStrategy(config.reloadStrategy, actionLabel);
}

async function executeDisable(): Promise<void> {
  const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
  if (wsConfig.get<boolean>('enabled') !== false) {
    await wsConfig.update('enabled', false, vscode.ConfigurationTarget.Global);
  }

  const config = readCurrentConfig();
  const resolved = resolveWorkbenchHtmlPath({
    customPath: config.workbenchHtmlPath,
    appRoot: vscode.env.appRoot,
  });

  const result = restoreFile(resolved.workbenchHtmlPath);
  if (result.action === 'noop') {
    await vscode.window.showInformationMessage(
      '当前未检测到已注入的 Teriri 样式，无需还原。',
    );
    return;
  }

  await handleReloadStrategy(
    config.reloadStrategy,
    '已禁用 Teriri 样式并还原原始 workbench.html 文件。',
  );
}

/**
 * 注册扩展基础命令：启用并应用样式、禁用并还原原始样式、重新应用样式。
 */
export function registerCommands(context: vscode.ExtensionContext): void {
  const enableCmd = vscode.commands.registerCommand(
    COMMAND_IDS.enable,
    async () => {
      try {
        await executeApply(context, true);
      } catch (error) {
        await reportError(error, '启用');
      }
    },
  );

  const disableCmd = vscode.commands.registerCommand(
    COMMAND_IDS.disable,
    async () => {
      try {
        await executeDisable();
      } catch (error) {
        await reportError(error, '禁用与还原');
      }
    },
  );

  const reapplyCmd = vscode.commands.registerCommand(
    COMMAND_IDS.reapply,
    async () => {
      try {
        await executeApply(context, false);
      } catch (error) {
        await reportError(error, '重新应用');
      }
    },
  );

  context.subscriptions.push(enableCmd, disableCmd, reapplyCmd);
}
