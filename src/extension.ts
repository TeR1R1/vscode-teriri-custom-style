import * as vscode from 'vscode';
import { registerCommands } from './commands/registerCommands';

/**
 * 扩展激活入口：注册基础命令与生命周期资源。
 */
export function activate(context: vscode.ExtensionContext): void {
  registerCommands(context);
}

/**
 * 扩展停用入口。
 * 说明：关闭或重载 VS Code 窗口时均会触发 deactivate，因此不在此处主动移除已注入样式；
 * 禁用清理通过命令 `teririStyle.disable` 完成，彻底卸载清理通过 `vscode:uninstall` 钩子完成。
 */
export function deactivate(): void {
  // 无额外常驻句柄需要手动销毁
}
