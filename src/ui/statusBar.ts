import * as vscode from 'vscode';
import { COMMAND_IDS } from '../constants';
import {
  InjectionStatusSnapshot,
  TeririStyleConfig,
} from '../types';
import {
  buildStatusBarViewModel,
  getStatusBarBackgroundToken,
  StatusBarBackgroundToken,
  StatusBarState,
  StatusBarViewModel,
} from './statusBarModel';
import { BRAND_FULL_NAME } from './copy';

export {
  buildStatusBarViewModel,
  getStatusBarBackgroundToken,
  StatusBarBackgroundToken,
  StatusBarState,
  StatusBarViewModel,
};

/**
 * 底部状态栏控制器：
 * - 根据 teririStyle.ui.showStatusBar 控制显示与隐藏；
 * - 展示当前状态（已启用 / 未注入 / 路径异常 / 已禁用 / 待重载）；
 * - 路径探测失败时高亮 errorBackground，未注入或待重载时高亮 warningBackground；
 * - Tooltip 展示已启用模块数量、预设方案与注入状态；
 * - 点击直接打开快捷控制面板（teririStyle.openControlPanel）。
 */
export class StatusBarController implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100,
    );
    this.item.name = BRAND_FULL_NAME;
    this.item.command = COMMAND_IDS.openControlPanel;
  }

  public refresh(params: {
    config: TeririStyleConfig;
    snapshot: InjectionStatusSnapshot;
    pendingReload: boolean;
  }): void {
    const vm = buildStatusBarViewModel(params);

    if (!vm.visible) {
      this.item.hide();
      return;
    }

    this.item.text = vm.text;
    const tooltip = new vscode.MarkdownString(vm.tooltipLines.join('\n'));
    tooltip.isTrusted = false;
    this.item.tooltip = tooltip;

    const backgroundToken = getStatusBarBackgroundToken(vm.state);
    this.item.backgroundColor = backgroundToken
      ? new vscode.ThemeColor(backgroundToken)
      : undefined;

    this.item.show();
  }

  public dispose(): void {
    this.item.dispose();
  }
}
