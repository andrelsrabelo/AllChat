import { useEffect, useMemo, useRef, useState } from 'react';
import { Account, TelegramBotStatus, TelegramMessage } from '../../shared/types';
import { IconBolt, IconSend } from './Icons';

interface Props {
  account: Account;
  active: boolean;
  messages: TelegramMessage[];
  status: TelegramBotStatus | undefined;
  onSaveToken: (accountId: string, token: string) => void;
  onStart: (accountId: string) => void;
  onStop: (accountId: string) => void;
  onSend: (accountId: string, chatId: number, text: string) => Promise<void>;
}

export default function TelegramBotView({
  account,
  active,
  messages,
  status,
  onSaveToken,
  onStart,
  onStop,
  onSend,
}: Props) {
  const [token, setToken] = useState(account.botToken ?? '');
  const [selectedChat, setSelectedChat] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);

  const running = status?.running ?? false;

  /** Conversas derivadas do fluxo de mensagens recebidas. */
  const chats = useMemo(() => {
    const map = new Map<number, { title: string; last: TelegramMessage }>();
    for (const msg of messages) {
      map.set(msg.chatId, { title: msg.chatTitle, last: msg });
    }
    return [...map.entries()]
      .map(([chatId, value]) => ({ chatId, ...value }))
      .sort((a, b) => b.last.date - a.last.date);
  }, [messages]);

  const visible = useMemo(
    () =>
      selectedChat === null
        ? messages
        : messages.filter((m) => m.chatId === selectedChat),
    [messages, selectedChat],
  );

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight });
  }, [visible.length]);

  const send = async () => {
    if (!draft.trim() || selectedChat === null) return;
    setSending(true);
    try {
      await onSend(account.id, selectedChat, draft.trim());
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      className={`viewport ${active ? 'viewport--active' : 'viewport--hidden'}`}
      aria-hidden={!active}
    >
      <div className="bot">
        <aside className="bot__chats">
          <div className="bot__token">
            <label htmlFor={`token-${account.id}`}>TOKEN DO BOT</label>
            <input
              id={`token-${account.id}`}
              type="password"
              placeholder="123456:ABC-DEF…"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              onBlur={() => onSaveToken(account.id, token.trim())}
              disabled={running}
            />
            <p className="hint">
              Gere em <strong>@BotFather</strong>. O token é guardado
              criptografado no seu perfil do Windows.
            </p>

            {running ? (
              <button className="btn btn--ghost" onClick={() => onStop(account.id)}>
                Parar bot
              </button>
            ) : (
              <button
                className="btn btn--primary"
                disabled={!token.trim()}
                onClick={() => {
                  onSaveToken(account.id, token.trim());
                  onStart(account.id);
                }}
              >
                <IconBolt size={14} /> Conectar bot
              </button>
            )}

            <small
              className={`botstate botstate--${
                running ? 'on' : status?.error ? 'error' : 'off'
              }`}
            >
              {running
                ? `@${status?.username} · escutando`
                : (status?.error ?? 'Bot parado')}
            </small>
          </div>

          <div className="bot__chatlist">
            <button
              className={`bot__chat ${selectedChat === null ? 'is-active' : ''}`}
              onClick={() => setSelectedChat(null)}
            >
              <strong>Todas as conversas</strong>
              <small>{messages.length} mensagens</small>
            </button>
            {chats.map((chat) => (
              <button
                key={chat.chatId}
                className={`bot__chat ${
                  selectedChat === chat.chatId ? 'is-active' : ''
                }`}
                onClick={() => setSelectedChat(chat.chatId)}
              >
                <strong>{chat.title}</strong>
                <small>{chat.last.text.slice(0, 48)}</small>
              </button>
            ))}
          </div>
        </aside>

        <div className="bot__main">
          <div className="bot__feed" ref={feedRef}>
            {visible.length === 0 && (
              <div className="empty">
                <p>
                  {running
                    ? 'Nenhuma mensagem ainda. Mande algo para o bot no Telegram.'
                    : 'Conecte o bot para começar a receber mensagens em tempo real.'}
                </p>
              </div>
            )}
            {visible.map((msg) => (
              <article key={`${msg.chatId}-${msg.messageId}`} className="msg">
                <header>
                  <strong>{msg.from}</strong>
                  <span>{msg.chatTitle}</span>
                  <time>{new Date(msg.date).toLocaleTimeString('pt-BR')}</time>
                </header>
                <p>{msg.text}</p>
              </article>
            ))}
          </div>

          <div className="bot__composer">
            <input
              placeholder={
                selectedChat === null
                  ? 'Selecione uma conversa para responder'
                  : 'Escreva uma resposta…'
              }
              value={draft}
              disabled={!running || selectedChat === null || sending}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button
              className="btn btn--primary"
              disabled={!running || selectedChat === null || !draft.trim() || sending}
              onClick={() => void send()}
            >
              <IconSend size={14} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
