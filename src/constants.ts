import * as os from 'os';
import * as path from 'path';

/** 扩展配置命名空间 */
export const CONFIG_SECTION = 'teririStyle';

/** 扩展命令 ID 集合 */
export const COMMAND_IDS = {
  enable: 'teririStyle.enable',
  disable: 'teririStyle.disable',
  reapply: 'teririStyle.reapply',
} as const;

/** HTML 注入区块起止标记（用于幂等更新与干净卸载） */
export const INJECTION_MARKERS = {
  start: '<!-- !! TERIRI-CUSTOM-STYLE-START !! -->',
  end: '<!-- !! TERIRI-CUSTOM-STYLE-END !! -->',
  styleTagId: 'teriri-custom-style',
} as const;

/** 原始 workbench.html 备份后缀 */
export const BACKUP_SUFFIX = '.teriri-backup';

/** 持久化注入状态文件的默认路径（供卸载钩子读取并清理） */
export const DEFAULT_STATE_FILE_PATH = path.join(
  os.homedir(),
  '.teriri-custom-style',
  'state.json',
);

/** 扩展版本号标记（便于在生成样式中追踪元信息） */
export const EXTENSION_DISPLAY_NAME = 'Teriri Custom Style';
