import { app, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Auto-update opcional.
 *
 * Só roda quando o app está empacotado E existe um provider de publish no
 * `electron-builder.yml`. Sem isso o `electron-updater` lança "No published
 * versions" a cada abertura, então preferimos nem inicializar.
 */
export function initAutoUpdate(): void {
  if (!app.isPackaged) return;

  // Sem `publish` no electron-builder.yml, o instalador não gera o
  // app-update.yml e o electron-updater estoura ENOENT a cada abertura.
  // Verificar antes evita esse erro no log de todo boot.
  const config = path.join(process.resourcesPath, 'app-update.yml');
  if (!fs.existsSync(config)) return;

  // Import tardio: em dev o pacote pode nem estar instalado.
  let autoUpdater: typeof import('electron-updater').autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch {
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-downloaded', async (info) => {
    const { response } = await dialog.showMessageBox({
      type: 'info',
      buttons: ['Reiniciar agora', 'Depois'],
      defaultId: 0,
      cancelId: 1,
      title: 'Atualização disponível',
      message: `A versão ${info.version} do AllChat foi baixada.`,
      detail: 'Reinicie para aplicar. Suas contas e sessões são preservadas.',
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });

  autoUpdater.on('error', (err) => {
    console.warn('[updater]', err.message);
  });

  void autoUpdater.checkForUpdates().catch(() => {
    // Sem provider configurado ou sem rede: silencioso de propósito.
  });
}
