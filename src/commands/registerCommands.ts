import * as vscode from 'vscode';
import { COMMAND_IDS } from '../constants';
import { StyleService } from '../services/styleService';
import {
  exportProfileFlow,
  importProfileFlow,
  manageCustomCssFlow,
  openControlPanel,
  resetConfigFlow,
  selectPresetFlow,
  toggleModulesFlow,
} from '../ui/controlPanel';
import { COMMAND_OPERATION_NAMES } from '../ui/copy';

/**
 * 注册扩展全部 13 条命令，并统一托管到 ExtensionContext.subscriptions。
 */
export function registerCommands(
  context: vscode.ExtensionContext,
  service: StyleService,
): void {
  const register = (
    commandId: string,
    operationName: string,
    handler: () => Promise<unknown>,
  ): vscode.Disposable =>
    vscode.commands.registerCommand(commandId, async () => {
      try {
        await handler();
      } catch (error) {
        await service.reportError(error, operationName);
      }
    });

  context.subscriptions.push(
    register(
      COMMAND_IDS.openControlPanel,
      COMMAND_OPERATION_NAMES.openControlPanel,
      () => openControlPanel(service),
    ),
    register(
      COMMAND_IDS.toggleEnabled,
      COMMAND_OPERATION_NAMES.toggleEnabled,
      () => service.toggleEnabled(),
    ),
    register(
      COMMAND_IDS.selectPreset,
      COMMAND_OPERATION_NAMES.selectPreset,
      () => selectPresetFlow(service),
    ),
    register(
      COMMAND_IDS.toggleModules,
      COMMAND_OPERATION_NAMES.toggleModules,
      () => toggleModulesFlow(service),
    ),
    register(COMMAND_IDS.enable, COMMAND_OPERATION_NAMES.enable, () =>
      service.applyCurrentStyle({ forceEnableSetting: true }),
    ),
    register(COMMAND_IDS.disable, COMMAND_OPERATION_NAMES.disable, () =>
      service.disableAndRestore({ updateEnabledSetting: true }),
    ),
    register(COMMAND_IDS.reapply, COMMAND_OPERATION_NAMES.reapply, () =>
      service.applyCurrentStyle({ forceEnableSetting: false }),
    ),
    register(
      COMMAND_IDS.resetConfig,
      COMMAND_OPERATION_NAMES.resetConfig,
      () => resetConfigFlow(service),
    ),
    register(
      COMMAND_IDS.openSettings,
      COMMAND_OPERATION_NAMES.openSettings,
      () => service.openSettings(),
    ),
    register(
      COMMAND_IDS.previewCss,
      COMMAND_OPERATION_NAMES.previewCss,
      () => service.previewGeneratedCss(),
    ),
    register(
      COMMAND_IDS.exportProfile,
      COMMAND_OPERATION_NAMES.exportProfile,
      () => exportProfileFlow(service),
    ),
    register(
      COMMAND_IDS.importProfile,
      COMMAND_OPERATION_NAMES.importProfile,
      () => importProfileFlow(service),
    ),
    register(
      COMMAND_IDS.manageCustomCss,
      COMMAND_OPERATION_NAMES.manageCustomCss,
      () => manageCustomCssFlow(service),
    ),
  );
}
