import { BRAND_FULL_NAME } from '../ui/copy';

/** 新建外部自定义 CSS 模板时的默认文件名 */
export const DEFAULT_CUSTOM_CSS_FILENAME = 'teriri-custom.css';

/**
 * 纯函数：生成包含公共 `--teriri-*` CSS 变量令牌注释与示例规则的标准中文起始模板。
 */
export function buildCustomCssTemplate(): string {
  return [
    '/* ============================================================================',
    ` * ${BRAND_FULL_NAME} — 外部自定义 CSS 样式模板`,
    ' *',
    ' * 使用说明：',
    ' * 1. 本文件由扩展通过「管理外部自定义 CSS」自动生成并绑定，追加在内置样式末尾生效。',
    ' * 2. 开启“修改设置或外部自定义 CSS 自动联动”后，保存本文件将自动防抖（600ms）重注入。',
    ' * 3. 可随时在命令面板执行「预览当前生成的 CSS」核对最终拼接结果。',
    ' *',
    ' * 常用公共 CSS 变量令牌（随深浅色与高对比度主题自动更新）：',
    ' *   - 毛玻璃与滤镜：--teriri-blur / --teriri-blur-soft / --teriri-blur-strong',
    ' *                   --teriri-opacity / --teriri-brightness / --teriri-saturate',
    ' *                   --teriri-backdrop / --teriri-backdrop-elevated / --teriri-backdrop-subtle',
    ' *   - 圆角与间距：  --teriri-radius / --teriri-radius-sm / --teriri-list-radius',
    ' *                   --teriri-panel-radius / --teriri-overlay-radius',
    ' *                   --teriri-space-xs / --teriri-space-sm / --teriri-space-md',
    ' *   - 动效与缓动：  --teriri-duration-base / --teriri-duration-fast / --teriri-duration-quick',
    ' *                   --teriri-duration-slow / --teriri-easing',
    ' *   - 主题表面与边框：--teriri-surface-bg / --teriri-chrome-bg / --teriri-panel-bg',
    ' *                     --teriri-border-color / --teriri-shadow-color / --teriri-overlay-border',
    ' * ============================================================================ */',
    '',
    '/* 示例 1：微调命令面板浮层边框与圆角（取消下方注释即可生效）',
    '.monaco-workbench:not(.hc-black):not(.hc-light) .quick-input-widget {',
    '  border: var(--teriri-overlay-border);',
    '  border-radius: var(--teriri-overlay-radius);',
    '}',
    '*/',
    '',
    '/* 示例 2：自定义资源管理器文件列表行圆角与悬停过渡',
    '.monaco-workbench .explorer-folders-view .monaco-list-row {',
    '  border-radius: var(--teriri-list-radius);',
    '  transition: background-color var(--teriri-duration-quick) var(--teriri-easing);',
    '}',
    '*/',
    '',
    '/* 示例 3：按深色 / 浅色主题分别定制微调规则',
    '.monaco-workbench.vs-dark .part.statusbar {',
    '  border-top-color: var(--teriri-border-color);',
    '}',
    '.monaco-workbench.vs .part.statusbar {',
    '  border-top-color: var(--teriri-border-color);',
    '}',
    '*/',
    '',
  ].join('\n');
}
