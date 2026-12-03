import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';
import {
  Account,
  AppSettings,
  TelegramBotStatus,
  TelegramMessage,
} from '../shared/types';

/** Assina um canal e devolve a função de cancelamento. */
function on<T>(channel: string, handler: (payload: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: T) =>
    handler(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  window: {
    minimize: () => ipcRenderer.send(IPC.windowMinimize),
    toggleMaximize: () => ipcRenderer.send(IPC.windowMaximize),
    close: () => ipcRenderer.send(IPC.windowClose),
    isMaximized: (): Promise<boolean> =>
      ipcRenderer.invoke(IPC.windowIsMaximized),
    onMaximizedChange: (handler: (maximized: boolean) => void) =>
      on<boolean>(IPC.windowMaximizedChanged, handler),
  },

  accounts: {
    get: (): Promise<Account[]> => ipcRenderer.invoke(IPC.accountsGet),
    set: (accounts: Account[]): Promise<boolean> =>
      ipcRenderer.invoke(IPC.accountsSet, accounts),
  },

  settings: {
    get: (): Promise<AppSettings> => ipcRenderer.invoke(IPC.settingsGet),
    set: (settings: AppSettings): Promise<boolean> =>
      ipcRenderer.invoke(IPC.settingsSet, settings),
  },

  session: {
    prepare: (account: Account): Promise<boolean> =>
      ipcRenderer.invoke(IPC.sessionPrepare, account),
    clear: (partition: string): Promise<boolean> =>
      ipcRenderer.invoke(IPC.sessionClear, partition),
  },

  telegram: {
    start: (accountId: string, token: string): Promise<TelegramBotStatus> =>
      ipcRenderer.invoke(IPC.telegramStart, accountId, token),
    stop: (accountId: string): Promise<void> =>
      ipcRenderer.invoke(IPC.telegramStop, accountId),
    send: (accountId: string, chatId: number | string, text: string) =>
      ipcRenderer.invoke(IPC.telegramSend, accountId, chatId, text),
    status: (accountId: string): Promise<TelegramBotStatus> =>
      ipcRenderer.invoke(IPC.telegramStatus, accountId),
    onMessage: (handler: (msg: TelegramMessage) => void) =>
      on<TelegramMessage>(IPC.telegramMessage, handler),
    onStatus: (handler: (status: TelegramBotStatus) => void) =>
      on<TelegramBotStatus>(IPC.telegramStatus, handler),
  },

  notify: (title: string, body: string, accountId: string) =>
    ipcRenderer.send(IPC.notify, title, body, accountId),

  setBadge: (total: number) => ipcRenderer.send(IPC.setBadge, total),

  onActivateAccount: (handler: (accountId: string) => void) =>
    on<string>(IPC.activateAccount, handler),

  onOpenAddAccount: (handler: () => void) =>
    on<void>(IPC.openAddAccount, handler),
};

contextBridge.exposeInMainWorld('allchat', api);

export type AllChatApi = typeof api;
