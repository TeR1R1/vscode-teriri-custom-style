import * as vscode from 'vscode';
import { registerCommands } from './commands/registerCommands';
import { StyleService } from './services/styleService';

/**
 * 扩展激活入口（通过 onStartupFinished 或命令触发）：
 * - 初始化样式核心服务、受控外部 CSS 监听器与底部状态栏按钮；
 * - 注册全部 12 条命令与交互式 QuickPick 控制面板；
 * - 监听 teririStyle.* 配置变更（带防抖与重入保护）、活动颜色主题变化与窗口聚焦恢复；
 * - 异步非阻塞执行升级覆写自检，提示用户在编辑器自动更新后一键恢复样式。
 */
export function activate(context: vscode.ExtensionContext): void {
  const styleService = new StyleService(context);
  context.subscriptions.push(styleService);

  registerCommands(context, styleService);

  const configListener = vscode.workspace.onDidChangeConfiguration((event) => {
    styleService.handleConfigurationChange(event);
  });

  const themeListener = vscode.window.onDidChangeActiveColorTheme(() => {
    styleService.handleColorThemeChange();
  });

  const windowStateListener = vscode.window.onDidChangeWindowState((state) => {
    styleService.handleWindowStateChange(state);
  });

  context.subscriptions.push(
    configListener,
    themeListener,
    windowStateListener,
  );

  styleService.scheduleStartupUpgradeCheck();
}

/**
 * 扩展停用入口。
 * 说明：关闭或重载 VS Code 窗口时均会触发 deactivate，因此不在此处主动移除已注入样式；
 * 禁用清理通过命令 `teririStyle.disable` 完成，彻底卸载清理通过 `vscode:uninstall` 钩子完成。
 */
export function deactivate(): void {
  // 所有 Disposable 均已托管至 context.subscriptions 自动释放
}
