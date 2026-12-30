import * as fs from 'fs';
import * as vscode from 'vscode';
import { AUTO_APPLY_DEBOUNCE_MS, CONFIG_SECTION } from '../constants';
import {
  DebouncedTaskRunner,
  evaluateAutoApplyDecision,
  evaluateCustomCssSyncDecision,
} from '../config/autoSync';
import { parseConfig } from '../config/parser';
import { getResettableConfigKeys, MODULE_METADATA } from '../config/presets';
import {
  createUnsupportedHostError,
  InjectorError,
} from '../injector/errors';
import {
  applyCssToFile,
  deriveOwnerIdFromExtensionPath,
  FileInjectorOptions,
  getBackupPath,
  hasOwnerInjectedPath,
  restoreFile,
} from '../injector/fileInjector';
import { isHtmlPatched } from '../injector/htmlPatcher';
import { resolveWorkbenchHtmlPath } from '../injector/pathResolver';
import { resolveAndValidateCustomCssPath } from '../styles/customCssPath';
import { buildPreviewCssDocument, generateCss } from '../styles/generator';
import {
  CustomCssStatusSnapshot,
  InjectionStatusSnapshot,
  ReloadStrategy,
  TeririStyleConfig,
} from '../types';
import {
  BUTTON_LABELS,
  COMMAND_OPERATION_NAMES,
  formatApplySummary,
  formatErrorNotification,
  formatNotification,
  UNSUPPORTED_WEB_HOST_MESSAGE,
} from '../ui/copy';
import { StatusBarController } from '../ui/statusBar';
import { CustomCssWatcher } from './customCssWatcher';
import { ReloadStrategyDispatcher } from './reloadStrategy';

export interface ApplyStyleOptions {
  /** 是否在执行前强制将 teririStyle.enabled 置为 true */
  forceEnableSetting?: boolean;
  /** 操作来源说明，用于拼接通知文案 */
  reasonLabel?: string;
  /** 当目标文件内容无变更（noop）时是否静默返回（自动同步路径为 true） */
  silentOnNoop?: boolean;
}

/** 窗口失焦期间登记的待补同步动作 */
export interface PendingFocusSyncAction {
  readonly action: 'apply' | 'restore';
  readonly reasonLabel: string;
}

/**
 * 样式核心服务：统一协调配置读取、批量写入、样式注入/还原、
 * 重入抑制防抖联动、失焦补同步、升级覆写自检、主题监听与状态栏刷新。
 */
export class StyleService implements vscode.Disposable {
  private pendingReload = false;
  private lastKnownEnabled: boolean;
  private pendingAutoAction: 'apply' | 'restore' = 'apply';
  private pendingAutoReason = '检测到配置变更';
  private pendingFocusSyncAction: PendingFocusSyncAction | undefined;
  private upgradeOverwritePromptShown = false;
  private upgradeOverwriteCheckPendingOnFocus = false;
  private upgradeOverwriteCheckInFlight = false;
  private startupUpgradeCheckTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private lastCustomCssWatcherError: string | undefined;
  private readonly debouncedRunner: DebouncedTaskRunner;
  private readonly customCssWatcher: CustomCssWatcher;
  private readonly statusBar: StatusBarController;
  private readonly reloadDispatcher: ReloadStrategyDispatcher;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.statusBar = new StatusBarController();
    const initialConfig = this.readConfig();
    this.lastKnownEnabled = initialConfig.enabled;
    this.debouncedRunner = new DebouncedTaskRunner(
      () => this.executePendingAutoSync(),
      AUTO_APPLY_DEBOUNCE_MS,
    );
    this.customCssWatcher = new CustomCssWatcher({
      onChange: () => this.handleCustomCssFileChange(),
      onError: (error) => {
        const state = this.customCssWatcher.getState();
        this.lastCustomCssWatcherError = state.lastError ?? error.message;
      },
      onStateChange: (state) => {
        this.lastCustomCssWatcherError = state.lastError;
      },
    });
    this.reloadDispatcher = new ReloadStrategyDispatcher({
      showInformationMessage: (message, ...items) =>
        vscode.window.showInformationMessage(message, ...items),
      reloadWindow: () =>
        vscode.commands.executeCommand('workbench.action.reloadWindow'),
      onError: (error) => {
        void this.reportError(error, '重载窗口').catch(() => {
          // 忽略错误弹窗自身异常，避免产生未处理的 Promise 拒绝
        });
      },
    });
    this.syncCustomCssWatcher(initialConfig);
    this.refreshStatusBar(initialConfig);
  }

  /** 读取并解析当前生效的扩展配置 */
  public readConfig(): TeririStyleConfig {
    const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
    return parseConfig(wsConfig);
  }

  /** 当前是否存在已写入但尚未重载窗口的变更 */
  public isPendingReload(): boolean {
    return this.pendingReload;
  }

  /** 获取当前窗口失焦期间暂存的待补同步动作（只读快照） */
  public getPendingFocusSyncAction(): PendingFocusSyncAction | undefined {
    return this.pendingFocusSyncAction;
  }

  private clearPendingFocusSync(): void {
    this.pendingFocusSyncAction = undefined;
  }

  /** 当前是否运行在不支持本地桌面注入的浏览器 Web 宿主 */
  public isWebHost(): boolean {
    return vscode.env.uiKind === vscode.UIKind.Web;
  }

  /** 构造当前编辑器实例对应的注入器上下文选项（归属标识与 appRoot） */
  private getInjectorOptions(): FileInjectorOptions {
    const envOwnerId = process.env.TERIRI_STYLE_OWNER_ID?.trim();
    const ownerId =
      envOwnerId ||
      (this.context.extensionPath
        ? deriveOwnerIdFromExtensionPath(this.context.extensionPath)
        : undefined);
    return {
      ...(ownerId ? { ownerId } : {}),
      ...(vscode.env.appRoot ? { appRoot: vscode.env.appRoot } : {}),
    };
  }

  /** 探测当前 workbench.html 路径、注入标记与备份状态 */
  public inspectInjectionStatus(
    config: TeririStyleConfig = this.readConfig(),
  ): InjectionStatusSnapshot {
    if (this.isWebHost()) {
      return {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        unsupportedHost: true,
        errorMessage: UNSUPPORTED_WEB_HOST_MESSAGE,
      };
    }

    try {
      const resolved = resolveWorkbenchHtmlPath({
        customPath: config.workbenchHtmlPath,
        appRoot: vscode.env.appRoot,
      });
      const content = fs.readFileSync(resolved.workbenchHtmlPath, 'utf8');
      let realTargetPath = resolved.workbenchHtmlPath;
      try {
        realTargetPath = fs.realpathSync(resolved.workbenchHtmlPath);
      } catch {
        // 解析真实路径失败时安全回退到原始路径
      }
      const realBackupPath = getBackupPath(realTargetPath);
      const legacyBackupPath = getBackupPath(resolved.workbenchHtmlPath);
      const hasBackup =
        fs.existsSync(realBackupPath) ||
        (legacyBackupPath !== realBackupPath && fs.existsSync(legacyBackupPath));
      return {
        resolved: true,
        targetPath: resolved.workbenchHtmlPath,
        source: resolved.source,
        isPatched: isHtmlPatched(content),
        hasBackup,
      };
    } catch (error) {
      const errorMessage =
        error instanceof InjectorError
          ? error.message
          : error instanceof Error
            ? error.message
            : String(error);
      return {
        resolved: false,
        isPatched: false,
        hasBackup: false,
        errorMessage,
      };
    }
  }

  /** 查询当前外部自定义 CSS 路径解析、可读性与监听器健康状态快照 */
  public inspectCustomCssStatus(
    config: TeririStyleConfig = this.readConfig(),
  ): CustomCssStatusSnapshot {
    const rawPath = config.customCssPath.trim();
    const watcherState = this.customCssWatcher.getState();

    if (!rawPath) {
      return {
        configured: false,
        pathValid: true,
        readable: false,
        watcherStatus: watcherState.status,
        retryCount: watcherState.retryCount,
      };
    }

    const validation = resolveAndValidateCustomCssPath(rawPath);
    const effectiveLastError =
      watcherState.lastError ??
      this.lastCustomCssWatcherError ??
      (!validation.ok || !validation.readable
        ? validation.errorMessage
        : undefined);

    return {
      configured: true,
      configuredPath: rawPath,
      resolvedPath: validation.resolvedPath ?? watcherState.resolvedPath,
      realTargetPath: validation.realTargetPath ?? watcherState.realTargetPath,
      pathValid: validation.ok,
      readable: validation.ok && validation.exists && validation.readable,
      watcherStatus: watcherState.status,
      retryCount: watcherState.retryCount,
      lastError: effectiveLastError,
    };
  }

  /** 立即刷新底部状态栏 */
  public refreshStatusBar(
    config: TeririStyleConfig = this.readConfig(),
  ): void {
    const snapshot = this.inspectInjectionStatus(config);
    this.statusBar.refresh({
      config,
      snapshot,
      pendingReload: this.pendingReload,
    });
  }

  /** 打开本扩展的 VS Code 设置页 */
  public async openSettings(): Promise<void> {
    await vscode.commands.executeCommand(
      'workbench.action.openSettings',
      `@ext:${this.context.extension.id}`,
    );
  }

  /**
   * 基于当前生效配置与主题状态生成完整 CSS 并在新标签页预览（不修改 workbench.html）。
   */
  public async previewGeneratedCss(): Promise<void> {
    const config = this.readConfig();
    const preview = buildPreviewCssDocument(config, {
      detectedColorTheme: this.detectColorThemeKind(),
    });

    for (const warning of preview.warnings) {
      void vscode.window.showWarningMessage(formatNotification(warning));
    }

    const doc = await vscode.workspace.openTextDocument({
      language: 'css',
      content: preview.content,
    });
    await vscode.window.showTextDocument(doc, { preview: true });
  }

  /** 统一错误提示（含跨平台权限修复指引） */
  public async reportError(
    error: unknown,
    operationName: string,
  ): Promise<void> {
    if (error instanceof InjectorError) {
      if (error.code === 'UNSUPPORTED_HOST') {
        await vscode.window.showWarningMessage(
          formatErrorNotification(operationName, error.toUserMessage()),
        );
        return;
      }
      const openSettingsBtn = BUTTON_LABELS.openSettings;
      const choice = await vscode.window.showErrorMessage(
        formatErrorNotification(operationName, error.toUserMessage()),
        openSettingsBtn,
      );
      if (choice === openSettingsBtn) {
        await this.openSettings();
      }
      return;
    }

    const detail = error instanceof Error ? error.message : String(error);
    await vscode.window.showErrorMessage(
      formatErrorNotification(operationName, detail),
    );
  }

  /**
   * 在重入抑制窗口内批量更新配置项，避免 onDidChangeConfiguration 触发多次重复注入与弹窗。
   */
  public async updateSettingsBatch(
    updates: Record<string, unknown>,
    options: { applyAfter?: boolean; reasonLabel?: string } = {},
  ): Promise<void> {
    const { applyAfter = true, reasonLabel } = options;
    this.clearPendingFocusSync();

    await this.debouncedRunner.runSuppressed(async () => {
      const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
      for (const [key, value] of Object.entries(updates)) {
        await wsConfig.update(key, value, vscode.ConfigurationTarget.Global);
      }
      this.lastKnownEnabled = this.readConfig().enabled;
    });

    const updatedConfig = this.readConfig();
    this.syncCustomCssWatcher(updatedConfig);
    this.refreshStatusBar(updatedConfig);

    if (applyAfter) {
      if (updatedConfig.enabled) {
        await this.applyCurrentStyle({ reasonLabel });
      } else {
        this.showNonBlockingInfo(
          formatNotification(
            `${reasonLabel ? `${reasonLabel}，` : ''}配置已保存（当前样式处于已禁用状态，启用后将自动生效）。`,
          ),
        );
      }
    }
  }

  /**
   * 应用当前配置生成的样式到 workbench.html。
   */
  public async applyCurrentStyle(
    options: ApplyStyleOptions = {},
  ): Promise<void> {
    this.clearPendingFocusSync();
    this.upgradeOverwriteCheckPendingOnFocus = false;

    if (this.isWebHost()) {
      this.refreshStatusBar();
      throw createUnsupportedHostError();
    }

    const {
      forceEnableSetting = false,
      reasonLabel,
      silentOnNoop = false,
    } = options;

    if (forceEnableSetting) {
      await this.debouncedRunner.runSuppressed(async () => {
        const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
        if (wsConfig.get<boolean>('enabled') === false) {
          await wsConfig.update('enabled', true, vscode.ConfigurationTarget.Global);
        }
        this.lastKnownEnabled = true;
      });
    }

    const config = this.readConfig();
    this.lastKnownEnabled = config.enabled;
    this.syncCustomCssWatcher(config);

    const resolved = resolveWorkbenchHtmlPath({
      customPath: config.workbenchHtmlPath,
      appRoot: vscode.env.appRoot,
    });
    const injectorOptions = this.getInjectorOptions();

    if (!config.enabled) {
      const result = await restoreFile(
        resolved.workbenchHtmlPath,
        injectorOptions,
      );
      if (result.action === 'noop') {
        this.refreshStatusBar(config);
        this.showNonBlockingInfo(
          formatNotification('全局总开关当前为已禁用状态，且未检测到已注入样式。'),
        );
        return;
      }
      this.pendingReload = true;
      this.refreshStatusBar(config);
      this.handleReloadStrategy(
        config.reloadStrategy,
        formatNotification('检测到全局总开关已禁用，已安全还原原始样式。'),
      );
      return;
    }

    const generated = generateCss(config, {
      detectedColorTheme: this.detectColorThemeKind(),
    });

    for (const warning of generated.warnings) {
      void vscode.window.showWarningMessage(formatNotification(warning));
    }

    const result = await applyCssToFile(
      resolved.workbenchHtmlPath,
      generated.css,
      injectorOptions,
    );
    if (result.action === 'noop') {
      this.refreshStatusBar(config);
      if (!silentOnNoop) {
        const prefix = reasonLabel ? `${reasonLabel}，` : '';
        this.showNonBlockingInfo(
          formatNotification(`${prefix}当前注入样式已是最新，无需重新加载窗口。`),
        );
      }
      return;
    }

    this.pendingReload = true;
    this.refreshStatusBar(config);

    const actionLabel = formatApplySummary({
      action: result.action === 'injected' ? 'injected' : 'updated',
      enabledModuleCount: generated.enabledModules.length,
      totalModuleCount: MODULE_METADATA.length,
      reasonLabel,
    });

    this.handleReloadStrategy(config.reloadStrategy, actionLabel);
  }

  /**
   * 禁用样式并还原原始 workbench.html。
   */
  public async disableAndRestore(
    options: { updateEnabledSetting?: boolean; silentOnNoop?: boolean } = {},
  ): Promise<void> {
    this.clearPendingFocusSync();
    this.upgradeOverwriteCheckPendingOnFocus = false;

    if (this.isWebHost()) {
      this.refreshStatusBar();
      throw createUnsupportedHostError();
    }

    const { updateEnabledSetting = true, silentOnNoop = false } = options;

    if (updateEnabledSetting) {
      await this.debouncedRunner.runSuppressed(async () => {
        const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
        if (wsConfig.get<boolean>('enabled') !== false) {
          await wsConfig.update('enabled', false, vscode.ConfigurationTarget.Global);
        }
        this.lastKnownEnabled = false;
      });
    }

    const config = this.readConfig();
    this.lastKnownEnabled = config.enabled;
    this.syncCustomCssWatcher(config);

    const resolved = resolveWorkbenchHtmlPath({
      customPath: config.workbenchHtmlPath,
      appRoot: vscode.env.appRoot,
    });

    const result = await restoreFile(
      resolved.workbenchHtmlPath,
      this.getInjectorOptions(),
    );
    if (result.action === 'noop') {
      this.refreshStatusBar(config);
      if (!silentOnNoop) {
        this.showNonBlockingInfo(
          formatNotification('当前未检测到已注入的样式，无需还原。'),
        );
      }
      return;
    }

    this.pendingReload = true;
    this.refreshStatusBar(config);
    this.handleReloadStrategy(
      config.reloadStrategy,
      formatNotification('已禁用样式并还原原始 workbench.html 文件。'),
    );
  }

  /** 一键切换启用/禁用状态（结合实际注入快照判定，避免未注入时误触发禁用还原） */
  public async toggleEnabled(): Promise<void> {
    const config = this.readConfig();
    const snapshot = this.inspectInjectionStatus(config);
    if (config.enabled && snapshot.resolved && snapshot.isPatched) {
      await this.disableAndRestore({ updateEnabledSetting: true });
    } else {
      await this.applyCurrentStyle({
        forceEnableSetting: true,
        reasonLabel: config.enabled ? '已应用当前启用配置' : '已切换为启用状态',
      });
    }
  }

  /**
   * 恢复全部扩展配置为默认值，并自动重新应用一次样式。
   */
  public async resetAllSettings(): Promise<void> {
    this.clearPendingFocusSync();
    const keys = getResettableConfigKeys();
    await this.debouncedRunner.runSuppressed(async () => {
      const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
      for (const key of keys) {
        await wsConfig.update(key, undefined, vscode.ConfigurationTarget.Global);
      }
      this.lastKnownEnabled = this.readConfig().enabled;
    });

    const resetConfig = this.readConfig();
    this.syncCustomCssWatcher(resetConfig);
    this.refreshStatusBar(resetConfig);
    await this.applyCurrentStyle({ reasonLabel: '已恢复默认配置' });
  }

  /**
   * 响应 vscode.workspace.onDidChangeConfiguration：
   * 1. 立即刷新状态栏；
   * 2. 若启用了 autoApplyOnConfigChange 且非内部批量写入窗口：
   *    - 窗口聚焦时按 600ms 防抖自动应用或还原；
   *    - 窗口失焦时登记待同步动作，待窗口重新聚焦后自动补触发。
   */
  public handleConfigurationChange(
    event: vscode.ConfigurationChangeEvent,
  ): void {
    if (!event.affectsConfiguration(CONFIG_SECTION)) {
      return;
    }

    const config = this.readConfig();
    const previousEnabled = this.lastKnownEnabled;
    this.lastKnownEnabled = config.enabled;

    this.syncCustomCssWatcher(config);
    this.refreshStatusBar(config);

    if (this.isWebHost()) {
      this.debouncedRunner.cancel();
      this.clearPendingFocusSync();
      return;
    }

    if (this.debouncedRunner.isSuppressed) {
      return;
    }

    if (!config.autoApplyOnConfigChange) {
      this.debouncedRunner.cancel();
      this.clearPendingFocusSync();
      return;
    }

    const decision = evaluateAutoApplyDecision({
      event,
      config,
      previousEnabled,
      isWindowFocused: vscode.window.state.focused,
    });

    if (decision.kind === 'none') {
      return;
    }

    if (decision.kind === 'deferUntilFocus') {
      this.pendingFocusSyncAction = {
        action: decision.action,
        reasonLabel: '检测到配置变更',
      };
      return;
    }

    this.clearPendingFocusSync();
    this.pendingAutoAction = decision.action;
    this.pendingAutoReason = '检测到配置变更';
    this.debouncedRunner.schedule();
  }

  /**
   * 响应 vscode.window.onDidChangeWindowState：
   * 当窗口重新获得焦点时：
   * 1. 若启动期升级覆写自检曾因失焦被推迟，则异步补执行一次自检；
   * 2. 若失焦期间登记了待同步动作，则经防抖调度器补触发幂等同步。
   */
  public handleWindowStateChange(state: vscode.WindowState): void {
    if (!state.focused || this.disposed) {
      return;
    }

    if (this.isWebHost()) {
      this.clearPendingFocusSync();
      this.upgradeOverwriteCheckPendingOnFocus = false;
      return;
    }

    if (
      this.upgradeOverwriteCheckPendingOnFocus &&
      !this.upgradeOverwritePromptShown
    ) {
      this.upgradeOverwriteCheckPendingOnFocus = false;
      void this.checkForUpgradeOverwrite();
    }

    const pending = this.pendingFocusSyncAction;
    if (!pending) {
      return;
    }

    this.clearPendingFocusSync();
    const config = this.readConfig();
    if (!config.autoApplyOnConfigChange) {
      return;
    }

    this.pendingAutoAction = pending.action;
    this.pendingAutoReason = pending.reasonLabel;
    this.debouncedRunner.schedule();
  }

  /**
   * 在扩展激活后异步非阻塞调度一次升级覆写自检，避免阻塞 activate() 返回。
   */
  public scheduleStartupUpgradeCheck(): void {
    if (this.disposed || this.isWebHost()) {
      return;
    }
    if (this.startupUpgradeCheckTimer !== undefined) {
      clearTimeout(this.startupUpgradeCheckTimer);
    }
    this.startupUpgradeCheckTimer = setTimeout(() => {
      this.startupUpgradeCheckTimer = undefined;
      void this.checkForUpgradeOverwrite();
    }, 0);
  }

  /**
   * 激活期升级覆写自检：
   * 仅在非 Web 宿主、config.enabled 为 true、目标路径解析成功、磁盘文件未注入、
   * 且持久化状态存在当前 ownerId 对该归一化真实路径的历史注入记录时，判定为疑似编辑器升级覆写。
   * - 非聚焦窗口仅静默刷新状态栏并推迟至重聚焦时提示；
   * - 聚焦窗口每次会话最多弹出一次非阻塞提示，提供“重新应用样式”与“忽略”按钮。
   */
  public async checkForUpgradeOverwrite(): Promise<boolean> {
    if (
      this.disposed ||
      this.upgradeOverwritePromptShown ||
      this.upgradeOverwriteCheckInFlight ||
      this.isWebHost()
    ) {
      return false;
    }

    this.upgradeOverwriteCheckInFlight = true;
    try {
      const config = this.readConfig();
      if (!config.enabled) {
        this.upgradeOverwriteCheckPendingOnFocus = false;
        return false;
      }

      let resolvedPath: string;
      try {
        resolvedPath = resolveWorkbenchHtmlPath({
          customPath: config.workbenchHtmlPath,
          appRoot: vscode.env.appRoot,
        }).workbenchHtmlPath;
      } catch {
        return false;
      }

      let htmlContent: string;
      try {
        htmlContent = await fs.promises.readFile(resolvedPath, 'utf8');
      } catch {
        return false;
      }

      if (this.disposed) {
        return false;
      }

      if (isHtmlPatched(htmlContent)) {
        this.upgradeOverwriteCheckPendingOnFocus = false;
        return false;
      }

      if (!hasOwnerInjectedPath(resolvedPath, this.getInjectorOptions())) {
        this.upgradeOverwriteCheckPendingOnFocus = false;
        return false;
      }

      this.refreshStatusBar(config);

      if (!vscode.window.state.focused) {
        this.upgradeOverwriteCheckPendingOnFocus = true;
        return false;
      }

      this.upgradeOverwritePromptShown = true;
      this.upgradeOverwriteCheckPendingOnFocus = false;

      const reapplyBtn = BUTTON_LABELS.reapplyStyle;
      const ignoreBtn = BUTTON_LABELS.ignore;
      const promptMessage = formatNotification(
        '检测到编辑器更新后原有样式注入已被覆盖，是否立即重新应用样式？',
      );

      void Promise.resolve(
        vscode.window.showInformationMessage(
          promptMessage,
          reapplyBtn,
          ignoreBtn,
        ),
      )
        .then(async (choice) => {
          if (choice === reapplyBtn && !this.disposed) {
            await this.applyCurrentStyle({
              reasonLabel: '编辑器更新后恢复样式',
            });
          }
        })
        .catch((error) => {
          void this.reportError(error, COMMAND_OPERATION_NAMES.reapply).catch(
            () => {
              // 忽略错误弹窗自身异常，避免产生未处理的 Promise 拒绝
            },
          );
        });

      return true;
    } finally {
      this.upgradeOverwriteCheckInFlight = false;
    }
  }

  /**
   * 响应 vscode.window.onDidChangeActiveColorTheme：
   * theme.mode 为 auto 时已通过 `.monaco-workbench.vs/.vs-dark/.hc-light/.hc-black` 纯 CSS 实时适配，
   * 无需重写 workbench.html 或弹窗提示重载，仅刷新状态栏即可。
   */
  public handleColorThemeChange(): void {
    const config = this.readConfig();
    this.refreshStatusBar(config);
  }

  private syncCustomCssWatcher(
    config: TeririStyleConfig = this.readConfig(),
  ): void {
    if (this.isWebHost()) {
      this.customCssWatcher.update('', false);
      return;
    }
    const shouldWatch =
      config.enabled &&
      config.autoApplyOnConfigChange &&
      config.customCssPath.trim().length > 0;
    this.customCssWatcher.update(config.customCssPath, shouldWatch);
  }

  private handleCustomCssFileChange(): void {
    if (this.isWebHost()) {
      return;
    }
    const config = this.readConfig();
    const decision = evaluateCustomCssSyncDecision({
      config,
      isWindowFocused: vscode.window.state.focused,
    });

    if (decision === 'none') {
      return;
    }

    if (decision === 'deferUntilFocus') {
      this.pendingFocusSyncAction = {
        action: 'apply',
        reasonLabel: '检测到外部自定义 CSS 变更',
      };
      return;
    }

    this.clearPendingFocusSync();
    this.pendingAutoAction = 'apply';
    this.pendingAutoReason = '检测到外部自定义 CSS 变更';
    this.debouncedRunner.schedule();
  }

  private async executePendingAutoSync(): Promise<void> {
    if (this.isWebHost()) {
      return;
    }
    const latestConfig = this.readConfig();
    if (!latestConfig.autoApplyOnConfigChange) {
      return;
    }
    try {
      if (this.pendingAutoAction === 'restore') {
        await this.disableAndRestore({
          updateEnabledSetting: false,
          silentOnNoop: true,
        });
      } else {
        await this.applyCurrentStyle({
          reasonLabel: this.pendingAutoReason,
          silentOnNoop: true,
        });
      }
    } catch (error) {
      // 非阻塞展示错误弹窗，避免占用 DebouncedTaskRunner 运行锁阻断后续自动同步重试
      void this.reportError(error, '自动同步').catch(() => {
        // 忽略错误弹窗自身异常，避免产生未处理的 Promise 拒绝
      });
    }
  }

  private detectColorThemeKind(): 'dark' | 'light' {
    const kind = vscode.window.activeColorTheme.kind;
    return kind === vscode.ColorThemeKind.Light ||
      kind === vscode.ColorThemeKind.HighContrastLight
      ? 'light'
      : 'dark';
  }

  private showNonBlockingInfo(message: string): void {
    void Promise.resolve(vscode.window.showInformationMessage(message)).catch(
      () => {
        // 忽略信息通知自身异常，避免产生未处理的 Promise 拒绝
      },
    );
  }

  private handleReloadStrategy(
    strategy: ReloadStrategy,
    successSummary: string,
  ): void {
    this.reloadDispatcher.dispatch(strategy, successSummary);
  }

  public dispose(): void {
    this.disposed = true;
    this.clearPendingFocusSync();
    this.upgradeOverwriteCheckPendingOnFocus = false;
    if (this.startupUpgradeCheckTimer !== undefined) {
      clearTimeout(this.startupUpgradeCheckTimer);
      this.startupUpgradeCheckTimer = undefined;
    }
    this.customCssWatcher.dispose();
    this.debouncedRunner.dispose();
    this.statusBar.dispose();
  }
}
