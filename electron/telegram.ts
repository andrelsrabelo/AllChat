import TelegramBot from 'node-telegram-bot-api';
import { TelegramBotStatus, TelegramMessage } from '../shared/types';

type Emit = (channel: string, payload: unknown) => void;

interface Entry {
  bot: TelegramBot;
  status: TelegramBotStatus;
}

/**
 * Gerencia os bots do Telegram no processo main.
 *
 * Só cobre `kind: 'telegram-bot'` (Bot API por token). Contas pessoais usam
 * `telegram-web`, que roda no webview como o WhatsApp — a Bot API não dá acesso
 * às conversas de uma conta pessoal, isso exigiria MTProto/TDLib.
 */
export class TelegramManager {
  private bots = new Map<string, Entry>();

  constructor(
    private emit: Emit,
    private channels: { message: string; status: string },
  ) {}

  list(): TelegramBotStatus[] {
    return [...this.bots.values()].map((e) => e.status);
  }

  statusOf(accountId: string): TelegramBotStatus {
    return (
      this.bots.get(accountId)?.status ?? { accountId, running: false }
    );
  }

  async start(accountId: string, token: string): Promise<TelegramBotStatus> {
    await this.stop(accountId);

    const status: TelegramBotStatus = { accountId, running: false };

    let bot: TelegramBot;
    try {
      bot = new TelegramBot(token, {
        polling: { interval: 1000, autoStart: true, params: { timeout: 30 } },
      });
    } catch (err) {
      status.error = err instanceof Error ? err.message : String(err);
      this.emit(this.channels.status, status);
      return status;
    }

    bot.on('message', (msg) => {
      const payload: TelegramMessage = {
        accountId,
        messageId: msg.message_id,
        chatId: msg.chat.id,
        chatTitle:
          msg.chat.title ??
          [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ') ??
          String(msg.chat.id),
        from:
          [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') ||
          msg.from?.username ||
          'desconhecido',
        text: msg.text ?? msg.caption ?? '[mídia]',
        date: msg.date * 1000,
      };
      this.emit(this.channels.message, payload);
    });

    bot.on('polling_error', (err) => {
      const entry = this.bots.get(accountId);
      if (!entry) return;
      entry.status.error = err.message;
      entry.status.running = false;
      this.emit(this.channels.status, entry.status);
    });

    this.bots.set(accountId, { bot, status });

    try {
      const me = await bot.getMe();
      status.username = me.username;
      status.running = true;
      status.error = undefined;
    } catch (err) {
      status.error =
        err instanceof Error ? err.message : 'token inválido ou sem rede';
      status.running = false;
      await this.stop(accountId);
    }

    this.emit(this.channels.status, status);
    return status;
  }

  async stop(accountId: string): Promise<void> {
    const entry = this.bots.get(accountId);
    if (!entry) return;
    this.bots.delete(accountId);
    try {
      await entry.bot.stopPolling({ cancel: true });
    } catch {
      // polling já encerrado — nada a fazer
    }
    this.emit(this.channels.status, { accountId, running: false });
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.bots.keys()].map((id) => this.stop(id)));
  }

  async send(accountId: string, chatId: number | string, text: string) {
    const entry = this.bots.get(accountId);
    if (!entry) throw new Error('bot não está rodando');
    return entry.bot.sendMessage(chatId, text);
  }
}
