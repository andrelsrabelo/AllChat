import { app, safeStorage } from 'electron';
import Store from 'electron-store';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Account, AppSettings, DEFAULT_SETTINGS } from '../shared/types';

interface Schema {
  accounts: Account[];
  settings: AppSettings;
}

const KEY_FILE = 'allchat.key';

/**
 * Chave de criptografia do arquivo de contas.
 *
 * A chave em si é aleatória (32 bytes) e fica em disco protegida pelo DPAPI do
 * Windows via `safeStorage` — ou seja, só a conta de usuário do Windows que a
 * gerou consegue lê-la de volta. Copiar o arquivo para outra máquina não
 * decifra nada.
 *
 * Quando o SO não expõe criptografia (raro no Windows, comum em Linux sem
 * keyring), caímos para uma chave derivada de dados da instalação. Isso protege
 * contra leitura casual do JSON, não contra um atacante com acesso ao disco —
 * e o app avisa no log.
 */
function resolveEncryptionKey(): string {
  const keyPath = path.join(app.getPath('userData'), KEY_FILE);

  if (!safeStorage.isEncryptionAvailable()) {
    console.warn(
      '[store] safeStorage indisponível: usando chave derivada (proteção reduzida).',
    );
    return crypto
      .createHash('sha256')
      .update(`allchat:${app.getPath('userData')}`)
      .digest('hex');
  }

  if (fs.existsSync(keyPath)) {
    try {
      return safeStorage.decryptString(fs.readFileSync(keyPath));
    } catch (err) {
      // Perfil do Windows trocado ou arquivo corrompido: gera uma chave nova.
      // As contas antigas ficam ilegíveis e o store recria do zero.
      console.error('[store] falha ao decifrar a chave, recriando:', err);
    }
  }

  const key = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(keyPath, safeStorage.encryptString(key), { mode: 0o600 });
  return key;
}

let store: Store<Schema> | null = null;

export function getStore(): Store<Schema> {
  if (store) return store;

  const build = (clearInvalid: boolean) =>
    new Store<Schema>({
      name: 'accounts',
      encryptionKey: resolveEncryptionKey(),
      clearInvalidConfig: clearInvalid,
      defaults: { accounts: [], settings: DEFAULT_SETTINGS },
    });

  try {
    store = build(false);
  } catch (err) {
    console.error('[store] arquivo ilegível, reiniciando vazio:', err);
    store = build(true);
  }
  return store;
}

export function readAccounts(): Account[] {
  return [...getStore().get('accounts')].sort((a, b) => a.order - b.order);
}

export function writeAccounts(accounts: Account[]): void {
  getStore().set('accounts', accounts);
}

export function readSettings(): AppSettings {
  return { ...DEFAULT_SETTINGS, ...getStore().get('settings') };
}

export function writeSettings(settings: AppSettings): void {
  getStore().set('settings', settings);
}
