import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron';
import path from 'node:path';
import { IPC } from '../shared/ipc';
import { Account, BROWSER_UA } from '../shared/types';
import {
  clearSession,
  prepareSession,
  proxyCredentials,
  setNotificationPolicy,
} from './sessions';
import {
  readAccounts,
  readSettings,
  writeAccounts,
  writeSettings,
} from './store';
import { TelegramManager } from './telegram';
import { initAutoUpdate } from './updater';

const isDev = process.env.NODE_ENV === 'development';

/** Recalcula quais partições podem notificar, a partir do estado salvo. */
function syncNotificationPolicy(): void {
  setNotificationPolicy(
    readSettings().notifications,
    readAccounts().filter((a) => a.muted).map((a) => a.partition),
  );
}
const RENDERER_URL = 'http://localhost:5173';
const RENDERER_FILE = path.join(__dirname, '../../dist/index.html');
const PRELOAD = path.join(__dirname, 'preload.js');

/**
 * Assets de runtime ficam em `assets/`, não em `build/`.
 *
 * O electron-builder usa `build/` como buildResources e a exclui do pacote —
 * apontar o ícone para lá deixava a janela e a bandeja sem imagem no app
 * instalado, sem erro nenhum no log.
 */
const ASSETS = path.join(__dirname, '../../assets');
const APP_ICON = path.join(ASSETS, 'icon.ico');

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const telegram = new TelegramManager(
  (channel, payload) => mainWindow?.webContents.send(channel, payload),
  { message: IPC.telegramMessage, status: IPC.telegramStatus },
);

/**
 * Uma instância só: abrir o .exe de novo apenas traz a janela para frente.
 *
 * A inicialização inteira fica DENTRO desta trava. Registrar `whenReady` fora
 * dela fazia a segunda instância subir completa — janela, bandeja e updater —
 * antes de o `app.quit()` derrubá-la: na tela apareciam duas janelas por ~1s e
 * uma sumia, além de dois processos mexendo no mesmo userData ao mesmo tempo.
 */
const gotInstanceLock = app.requestSingleInstanceLock();

if (!gotInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(startApp);
}

function createWindow() {
  const settings = readSettings();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 620,
    show: !settings.startMinimized,
    backgroundColor: '#0a0d0c',
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    icon: APP_ICON,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true, // necessário para as <webview> de cada conta
      spellcheck: true,
    },
  });

  if (isDev) {
    void mainWindow.loadURL(RENDERER_URL);
  } else {
    void mainWindow.loadFile(RENDERER_FILE);
  }

  const emitMaximized = () =>
    mainWindow?.webContents.send(
      IPC.windowMaximizedChanged,
      mainWindow.isMaximized(),
    );
  mainWindow.on('maximize', emitMaximized);
  mainWindow.on('unmaximize', emitMaximized);

  mainWindow.on('close', (event) => {
    if (quitting || !readSettings().minimizeToTray) return;
    event.preventDefault();
    mainWindow?.hide();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Nada abre janela nova: links externos vão para o navegador padrão.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showWindow() {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function buildTray() {
  const icon = nativeImage.createFromPath(APP_ICON);

  // Um ícone vazio cria uma bandeja invisível — falha silenciosa que custa
  // caro para diagnosticar. Melhor gritar no log.
  if (icon.isEmpty()) {
    console.error(
      `[tray] ícone não carregou de ${APP_ICON} — a bandeja ficará sem imagem.`,
    );
  }

  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('AllChat');
  tray.on('click', () => showWindow());
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray) return;
  const accounts = readAccounts();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir AllChat', click: () => showWindow() },
      { type: 'separator' },
      ...accounts.map((acc) => ({
        label: `${acc.icon}  ${acc.name}`,
        click: () => {
          showWindow();
          mainWindow?.webContents.send(IPC.activateAccount, acc.id);
        },
      })),
      { type: 'separator' },
      {
        label: 'Nova conexão…',
        click: () => {
          showWindow();
          mainWindow?.webContents.send(IPC.openAddAccount);
        },
      },
      {
        label: 'Sair',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

/**
 * Hardening das <webview>. Cada webview carrega um site de terceiros, então
 * bloqueamos qualquer tentativa de ganhar privilégio de Node ou de abrir
 * janelas dentro do app.
 */
function hardenWebContents() {
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;

    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });

    contents.on('will-attach-webview', (_e, prefs) => {
      delete prefs.preload;
      prefs.nodeIntegration = false;
      prefs.contextIsolation = true;
    });

    contents.setUserAgent(BROWSER_UA);
  });
}

function registerIpc() {
  // --- Janela ---
  ipcMain.on(IPC.windowMinimize, () => mainWindow?.minimize());
  ipcMain.on(IPC.windowMaximize, () => {
    if (!mainWindow) return;
    mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
  });
  ipcMain.on(IPC.windowClose, () => mainWindow?.close());
  ipcMain.handle(IPC.windowIsMaximized, () => mainWindow?.isMaximized() ?? false);

  // --- Persistência ---
  ipcMain.handle(IPC.accountsGet, () => readAccounts());
  ipcMain.handle(IPC.accountsSet, (_e, accounts: Account[]) => {
    writeAccounts(accounts);
    accounts.forEach(prepareSession);
    syncNotificationPolicy();
    refreshTrayMenu();
    return true;
  });
  ipcMain.handle(IPC.settingsGet, () => readSettings());
  ipcMain.handle(IPC.settingsSet, (_e, settings) => {
    writeSettings(settings);
    syncNotificationPolicy();
    return true;
  });

  // --- Sessões ---
  ipcMain.handle(IPC.sessionPrepare, (_e, account: Account) => {
    prepareSession(account);
    return true;
  });
  ipcMain.handle(IPC.sessionClear, async (_e, partition: string) => {
    await clearSession(partition);
    return true;
  });

  // --- Telegram Bot ---
  ipcMain.handle(IPC.telegramStart, (_e, accountId: string, token: string) =>
    telegram.start(accountId, token),
  );
  ipcMain.handle(IPC.telegramStop, (_e, accountId: string) =>
    telegram.stop(accountId),
  );
  ipcMain.handle(
    IPC.telegramSend,
    (_e, accountId: string, chatId: number | string, text: string) =>
      telegram.send(accountId, chatId, text),
  );
  ipcMain.handle(IPC.telegramStatus, (_e, accountId: string) =>
    telegram.statusOf(accountId),
  );

  // --- Notificações ---
  ipcMain.on(IPC.notify, (_e, title: string, body: string, accountId: string) => {
    if (!readSettings().notifications) return;
    const notification = new Notification({ title, body, silent: false });
    notification.on('click', () => {
      showWindow();
      mainWindow?.webContents.send(IPC.activateAccount, accountId);
    });
    notification.show();
  });

  ipcMain.on(IPC.setBadge, (_e, total: number) => {
    if (!mainWindow) return;
    mainWindow.setOverlayIcon(null, total > 0 ? `${total} não lidas` : '');
    tray?.setToolTip(total > 0 ? `AllChat — ${total} não lidas` : 'AllChat');
  });
}

/** Inicialização completa. Só roda na instância que detém a trava. */
function startApp() {
  app.setAppUserModelId('com.allchat.desktop');

  // Autenticação de proxy: responde com as credenciais da partição que pediu.
  app.on('login', (event, webContents, _details, authInfo, callback) => {
    if (!authInfo.isProxy) return;
    const partition = webContents?.session.storagePath ?? '';
    const creds =
      [...proxyCredentials.entries()].find(([key]) =>
        partition.includes(key.replace('persist:', '')),
      )?.[1] ?? null;
    if (!creds) return;
    event.preventDefault();
    callback(creds.username, creds.password);
  });

  hardenWebContents();
  registerIpc();
  createWindow();
  buildTray();

  // Prepara as sessões salvas antes do renderer montar as webviews.
  syncNotificationPolicy();
  readAccounts().forEach(prepareSession);

  initAutoUpdate();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

app.on('before-quit', () => {
  quitting = true;
  void telegram.stopAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
