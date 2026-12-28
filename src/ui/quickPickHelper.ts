import * as vscode from 'vscode';
import {
  InputBoxResult,
  MultiQuickPickOptions,
  MultiQuickPickResult,
  QuickPickResult,
  runMultiQuickPick,
  runSingleQuickPick,
  runValidatedInputBox,
  SingleQuickPickOptions,
  ValidatedInputBoxOptions,
} from './quickPickController';

export {
  InputBoxResult,
  MultiQuickPickOptions,
  MultiQuickPickResult,
  QuickPickResult,
  SingleQuickPickOptions,
  ValidatedInputBoxOptions,
};

/**
 * 基于 vscode.window.createQuickPick 封装的统一单选导航构造器（支持返回按钮与自动释放）。
 */
export function showSingleQuickPick<T extends vscode.QuickPickItem>(
  items: readonly T[],
  options: SingleQuickPickOptions<T>,
): Promise<QuickPickResult<T>> {
  const qp = vscode.window.createQuickPick<T>();
  return runSingleQuickPick(qp, items, options, vscode.QuickInputButtons.Back);
}

/**
 * 基于 vscode.window.createQuickPick 封装的统一多选导航构造器（支持返回按钮与自动释放）。
 */
export function showMultiQuickPick<T extends vscode.QuickPickItem>(
  items: readonly T[],
  options: MultiQuickPickOptions,
): Promise<MultiQuickPickResult<T>> {
  const qp = vscode.window.createQuickPick<T>();
  return runMultiQuickPick(qp, items, options, vscode.QuickInputButtons.Back);
}

/**
 * 基于 vscode.window.createInputBox 封装的统一输入导航构造器（支持实时校验、返回按钮与自动释放）。
 */
export function showValidatedInputBox(
  options: ValidatedInputBoxOptions,
): Promise<InputBoxResult> {
  const ib = vscode.window.createInputBox();
  return runValidatedInputBox(ib, options, vscode.QuickInputButtons.Back);
}
