/** 与 vscode.QuickPickItemKind.Separator (-1) 对齐的常量 */
export const QUICK_PICK_SEPARATOR_KIND = -1;

/** 与 vscode.Disposable 兼容的最小接口 */
export interface MinimalDisposable {
  dispose(): void;
}

/** 与 vscode.QuickInputButton 兼容的最小接口 */
export interface MinimalQuickInputButton {
  readonly iconPath?: unknown;
  readonly tooltip?: string;
}

/** 与 vscode.QuickPickItem 兼容的最小接口 */
export interface MinimalQuickPickItem {
  label: string;
  kind?: number;
  description?: string;
  detail?: string;
  picked?: boolean;
}

/** 与 vscode.QuickPick<T> 兼容的最小结构接口（便于脱离 VS Code 宿主进行单测） */
export interface MinimalQuickPick<T extends MinimalQuickPickItem>
  extends MinimalDisposable {
  title: string | undefined;
  placeholder: string | undefined;
  items: readonly T[];
  activeItems: readonly T[];
  selectedItems: readonly T[];
  canSelectMany: boolean;
  matchOnDescription: boolean;
  matchOnDetail: boolean;
  buttons: readonly MinimalQuickInputButton[];
  show(): void;
  hide(): void;
  onDidAccept(listener: () => void): MinimalDisposable;
  onDidTriggerButton(
    listener: (button: MinimalQuickInputButton) => void,
  ): MinimalDisposable;
  onDidHide(listener: () => void): MinimalDisposable;
}

/** 与 vscode.InputBox 兼容的最小结构接口 */
export interface MinimalInputBox extends MinimalDisposable {
  title: string | undefined;
  prompt: string | undefined;
  value: string;
  placeholder: string | undefined;
  validationMessage: string | { readonly message: string } | undefined;
  buttons: readonly MinimalQuickInputButton[];
  show(): void;
  hide(): void;
  onDidChangeValue(listener: (value: string) => void): MinimalDisposable;
  onDidAccept(listener: () => void): MinimalDisposable;
  onDidTriggerButton(
    listener: (button: MinimalQuickInputButton) => void,
  ): MinimalDisposable;
  onDidHide(listener: () => void): MinimalDisposable;
}

/** 单选 QuickPick 三态结果 */
export type QuickPickResult<T> =
  | { readonly kind: 'selected'; readonly item: T }
  | { readonly kind: 'back' }
  | { readonly kind: 'cancelled' };

/** 多选 QuickPick 三态结果 */
export type MultiQuickPickResult<T> =
  | { readonly kind: 'selected'; readonly items: readonly T[] }
  | { readonly kind: 'back' }
  | { readonly kind: 'cancelled' };

/** InputBox 三态结果 */
export type InputBoxResult =
  | { readonly kind: 'accepted'; readonly value: string }
  | { readonly kind: 'back' }
  | { readonly kind: 'cancelled' };

export interface SingleQuickPickOptions<T extends MinimalQuickPickItem> {
  title: string;
  placeHolder?: string;
  showBackButton?: boolean;
  matchOnDescription?: boolean;
  matchOnDetail?: boolean;
  activeItem?: T;
}

export interface MultiQuickPickOptions {
  title: string;
  placeHolder?: string;
  showBackButton?: boolean;
  matchOnDescription?: boolean;
  matchOnDetail?: boolean;
}

export interface ValidatedInputBoxOptions {
  title: string;
  prompt: string;
  value?: string;
  placeHolder?: string;
  showBackButton?: boolean;
  validateInput?: (value: string) => string | undefined;
}

/**
 * 绑定单选 QuickPick 生命周期：
 * - 支持原生 Back 按钮返回上一级；
 * - 自动忽略 Separator 项；
 * - 在 onDidHide 时统一释放全部事件监听与实例，防止资源泄漏。
 */
export function runSingleQuickPick<T extends MinimalQuickPickItem>(
  qp: MinimalQuickPick<T>,
  items: readonly T[],
  options: SingleQuickPickOptions<T>,
  backButton: MinimalQuickInputButton,
): Promise<QuickPickResult<T>> {
  return new Promise<QuickPickResult<T>>((resolve) => {
    let settled = false;
    const disposables: MinimalDisposable[] = [];

    const finish = (result: QuickPickResult<T>, hideAfter: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (hideAfter) {
        qp.hide();
      }
      resolve(result);
    };

    const cleanup = (): void => {
      for (const d of disposables) {
        d.dispose();
      }
      disposables.length = 0;
      qp.dispose();
    };

    qp.title = options.title;
    qp.placeholder = options.placeHolder;
    qp.canSelectMany = false;
    qp.matchOnDescription = options.matchOnDescription ?? true;
    qp.matchOnDetail = options.matchOnDetail ?? true;
    qp.items = items;
    if (options.activeItem) {
      qp.activeItems = [options.activeItem];
    }
    qp.buttons = options.showBackButton ? [backButton] : [];

    disposables.push(
      qp.onDidAccept(() => {
        const picked = qp.selectedItems[0];
        if (!picked || picked.kind === QUICK_PICK_SEPARATOR_KIND) {
          return;
        }
        finish({ kind: 'selected', item: picked }, true);
      }),
      qp.onDidTriggerButton((button) => {
        if (button === backButton) {
          finish({ kind: 'back' }, true);
        }
      }),
      qp.onDidHide(() => {
        finish({ kind: 'cancelled' }, false);
        cleanup();
      }),
    );

    qp.show();
  });
}

/**
 * 绑定多选 QuickPick 生命周期：
 * - 自动根据 item.picked 初始化已勾选集合；
 * - 支持原生 Back 按钮返回上一级；
 * - 在 onDidHide 时统一释放监听与实例。
 */
export function runMultiQuickPick<T extends MinimalQuickPickItem>(
  qp: MinimalQuickPick<T>,
  items: readonly T[],
  options: MultiQuickPickOptions,
  backButton: MinimalQuickInputButton,
): Promise<MultiQuickPickResult<T>> {
  return new Promise<MultiQuickPickResult<T>>((resolve) => {
    let settled = false;
    const disposables: MinimalDisposable[] = [];

    const finish = (
      result: MultiQuickPickResult<T>,
      hideAfter: boolean,
    ): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (hideAfter) {
        qp.hide();
      }
      resolve(result);
    };

    const cleanup = (): void => {
      for (const d of disposables) {
        d.dispose();
      }
      disposables.length = 0;
      qp.dispose();
    };

    qp.title = options.title;
    qp.placeholder = options.placeHolder;
    qp.canSelectMany = true;
    qp.matchOnDescription = options.matchOnDescription ?? true;
    qp.matchOnDetail = options.matchOnDetail ?? true;
    qp.items = items;
    qp.selectedItems = items.filter(
      (item) => item.kind !== QUICK_PICK_SEPARATOR_KIND && item.picked,
    );
    qp.buttons = options.showBackButton ? [backButton] : [];

    disposables.push(
      qp.onDidAccept(() => {
        const selected = qp.selectedItems.filter(
          (item) => item.kind !== QUICK_PICK_SEPARATOR_KIND,
        );
        finish({ kind: 'selected', items: selected }, true);
      }),
      qp.onDidTriggerButton((button) => {
        if (button === backButton) {
          finish({ kind: 'back' }, true);
        }
      }),
      qp.onDidHide(() => {
        finish({ kind: 'cancelled' }, false);
        cleanup();
      }),
    );

    qp.show();
  });
}

/**
 * 绑定带实时校验与返回按钮的 InputBox 生命周期：
 * - 输入变化及回车确认时均执行 validateInput；校验不通过时展示错误提示且不关闭；
 * - 支持原生 Back 按钮返回上一级子菜单；
 * - 在 onDidHide 时统一释放监听与实例。
 */
export function runValidatedInputBox(
  ib: MinimalInputBox,
  options: ValidatedInputBoxOptions,
  backButton: MinimalQuickInputButton,
): Promise<InputBoxResult> {
  return new Promise<InputBoxResult>((resolve) => {
    let settled = false;
    const disposables: MinimalDisposable[] = [];

    const finish = (result: InputBoxResult, hideAfter: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (hideAfter) {
        ib.hide();
      }
      resolve(result);
    };

    const cleanup = (): void => {
      for (const d of disposables) {
        d.dispose();
      }
      disposables.length = 0;
      ib.dispose();
    };

    ib.title = options.title;
    ib.prompt = options.prompt;
    ib.value = options.value ?? '';
    ib.placeholder = options.placeHolder;
    ib.buttons = options.showBackButton ? [backButton] : [];
    if (options.validateInput && ib.value.length > 0) {
      ib.validationMessage = options.validateInput(ib.value);
    }

    disposables.push(
      ib.onDidChangeValue((value) => {
        ib.validationMessage = options.validateInput
          ? options.validateInput(value)
          : undefined;
      }),
      ib.onDidAccept(() => {
        if (options.validateInput) {
          const message = options.validateInput(ib.value);
          ib.validationMessage = message;
          if (message !== undefined) {
            return;
          }
        }
        finish({ kind: 'accepted', value: ib.value }, true);
      }),
      ib.onDidTriggerButton((button) => {
        if (button === backButton) {
          finish({ kind: 'back' }, true);
        }
      }),
      ib.onDidHide(() => {
        finish({ kind: 'cancelled' }, false);
        cleanup();
      }),
    );

    ib.show();
  });
}
