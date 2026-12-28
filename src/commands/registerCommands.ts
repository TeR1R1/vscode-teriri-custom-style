import * as vscode from 'vscode';
import { COMMAND_IDS } from '../constants';
import { StyleService } from '../services/styleService';
import {
  exportProfileFlow,
  importProfileFlow,
  openControlPanel,
  resetConfigFlow,
  selectPresetFlow,
  toggleModulesFlow,
} from '../ui/controlPanel';

/**
 * 注册扩展全部 12 条命令，并统一托管到 ExtensionContext.subscriptions。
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
    register(COMMAND_IDS.openControlPanel, '打开快捷控制面板', () =>
      openControlPanel(service),
    ),
    register(COMMAND_IDS.toggleEnabled, '切换启用状态', () =>
      service.toggleEnabled(),
    ),
    register(COMMAND_IDS.selectPreset, '切换预设方案', () =>
      selectPresetFlow(service),
    ),
    register(COMMAND_IDS.toggleModules, '快速开关样式模块', () =>
      toggleModulesFlow(service),
    ),
    register(COMMAND_IDS.enable, '启用', () =>
      service.applyCurrentStyle({ forceEnableSetting: true }),
    ),
    register(COMMAND_IDS.disable, '禁用与还原', () =>
      service.disableAndRestore({ updateEnabledSetting: true }),
    ),
    register(COMMAND_IDS.reapply, '重新应用', () =>
      service.applyCurrentStyle({ forceEnableSetting: false }),
    ),
    register(COMMAND_IDS.resetConfig, '恢复默认配置', () =>
      resetConfigFlow(service),
    ),
    register(COMMAND_IDS.openSettings, '打开扩展设置', () =>
      service.openSettings(),
    ),
    register(COMMAND_IDS.previewCss, '预览当前生成的 CSS', () =>
      service.previewGeneratedCss(),
    ),
    register(COMMAND_IDS.exportProfile, '导出配置档案', () =>
      exportProfileFlow(service),
    ),
    register(COMMAND_IDS.importProfile, '导入配置档案', () =>
      importProfileFlow(service),
    ),
  );
}
