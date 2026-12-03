/**
 * Contrato compartilhado entre o processo main (Electron) e o renderer (React).
 * Este arquivo é compilado nos dois lados — não importe nada de `electron` aqui.
 */

export type AccountKind = 'whatsapp' | 'telegram-web' | 'telegram-bot';

export const TAB_COLORS = [
  '#3ddc97',
  '#4aa8ff',
  '#b388ff',
  '#7fd6ff',
  '#ff8a7a',
  '#8b9691',
] as const;

export type TabColor = (typeof TAB_COLORS)[number] | string;

export const WORKSPACE_ICONS = ['💼', '🏠', '🚀', '💬', '⚡'] as const;

export interface ProxyConfig {
  /** Ex.: "http://user:pass@host:8080" ou "socks5://host:1080" */
  rules: string;
  bypass?: string;
}

export interface Account {
  id: string;
  kind: AccountKind;
  /** Nome customizado exibido na aba, ex.: "André Pessoal" */
  name: string;
  color: TabColor;
  icon: string;
  /** Partição de sessão do Electron. Sempre `persist:<id>` para sobreviver a restarts. */
  partition: string;
  order: number;
  muted: boolean;
  createdAt: number;
  proxy?: ProxyConfig;
  /** Somente para kind === 'telegram-bot'. Guardado no store criptografado. */
  botToken?: string;
  /** URL inicial customizada (opcional, usa o padrão do tipo quando ausente). */
  startUrl?: string;
}

export interface AppSettings {
  activeAccountId: string | null;
  minimizeToTray: boolean;
  startMinimized: boolean;
  /** Notificações nativas do Windows para mensagens novas. */
  notifications: boolean;
  zoomFactor: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  activeAccountId: null,
  minimizeToTray: true,
  startMinimized: false,
  notifications: true,
  zoomFactor: 1,
};

/** Estado de conexão derivado, mantido apenas em memória no renderer. */
export type ConnectionStatus =
  | 'idle'
  | 'loading'
  | 'awaiting-qr'
  | 'connected'
  | 'error';

export interface TelegramMessage {
  accountId: string;
  messageId: number;
  chatId: number;
  chatTitle: string;
  from: string;
  text: string;
  date: number;
}

export interface TelegramBotStatus {
  accountId: string;
  running: boolean;
  username?: string;
  error?: string;
}

export interface UnreadUpdate {
  accountId: string;
  count: number;
}

export const WHATSAPP_URL = 'https://web.whatsapp.com/';
export const TELEGRAM_URL = 'https://web.telegram.org/k/';

/**
 * O WhatsApp Web recusa User-Agents que não reconhece (inclusive o do Electron).
 * Mantemos um UA de Chrome estável para as webviews.
 */
export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function startUrlFor(account: Pick<Account, 'kind' | 'startUrl'>): string {
  if (account.startUrl) return account.startUrl;
  return account.kind === 'whatsapp' ? WHATSAPP_URL : TELEGRAM_URL;
}
