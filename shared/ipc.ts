/** Nomes dos canais IPC. Centralizados para evitar strings soltas nos dois lados. */
export const IPC = {
  // Janela
  windowMinimize: 'window:minimize',
  windowMaximize: 'window:maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
  windowMaximizedChanged: 'window:maximized-changed',

  // Persistência
  accountsGet: 'accounts:get',
  accountsSet: 'accounts:set',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',

  // Sessões
  sessionPrepare: 'session:prepare',
  sessionClear: 'session:clear',

  // Telegram Bot
  telegramStart: 'telegram:start',
  telegramStop: 'telegram:stop',
  telegramSend: 'telegram:send',
  telegramStatus: 'telegram:status',
  telegramMessage: 'telegram:message',

  // Notificações / badge
  notify: 'app:notify',
  setBadge: 'app:set-badge',

  // Menu de aba a partir do tray/atalhos
  activateAccount: 'app:activate-account',
  openAddAccount: 'app:open-add-account',
} as const;
