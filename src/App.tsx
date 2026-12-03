import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Account,
  ConnectionStatus,
  TelegramBotStatus,
  TelegramMessage,
} from '../shared/types';
import AddAccountModal from './components/AddAccountModal';
import ErrorBoundary from './components/ErrorBoundary';
import SettingsModal from './components/SettingsModal';
import TabBar from './components/TabBar';
import TelegramBotView from './components/TelegramBotView';
import TitleBar from './components/TitleBar';
import WebviewHost, { type WebviewControls } from './components/WebviewHost';
import type { TabActions } from './components/TabBar';
import { useAppState } from './state/useAppState';

const MAX_FEED = 300;

export default function App() {
  const {
    ready,
    accounts,
    settings,
    addAccount,
    updateAccount,
    removeAccount,
    reorderAccounts,
    setActiveAccount,
    patchSettings,
  } = useAppState();

  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<Record<string, ConnectionStatus>>({});
  const [botStatus, setBotStatus] = useState<Record<string, TelegramBotStatus>>({});
  const [botMessages, setBotMessages] = useState<Record<string, TelegramMessage[]>>(
    {},
  );

  // Refs espelhando o estado: os listeners de IPC são registrados uma vez só e
  // precisam enxergar os valores atuais sem se reinscrever a cada render.
  const accountsRef = useRef<Account[]>([]);
  accountsRef.current = accounts;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = settings.activeAccountId;

  // Ações das webviews, publicadas por cada WebviewHost quando fica pronta.
  const controlsRef = useRef(new Map<string, WebviewControls>());
  const registerControls = useCallback(
    (accountId: string, controls: WebviewControls | null) => {
      if (controls) controlsRef.current.set(accountId, controls);
      else controlsRef.current.delete(accountId);
    },
    [],
  );

  const activeId = settings.activeAccountId;

  const totalUnread = useMemo(
    () => Object.values(unread).reduce((sum, n) => sum + n, 0),
    [unread],
  );

  const connectedCount = useMemo(
    () =>
      accounts.filter(
        (a) =>
          status[a.id] === 'connected' ||
          (a.kind === 'telegram-bot' && botStatus[a.id]?.running),
      ).length,
    [accounts, status, botStatus],
  );

  /**
   * Não lidas: alimenta apenas o badge da aba e o overlay da janela.
   *
   * A notificação do Windows para contas de webview é disparada pelo próprio
   * site — ela traz remetente e prévia, e duplicar aqui geraria dois toasts
   * por mensagem. O processo main controla se o site pode notificar, via
   * permissão da partição (ver `setNotificationPolicy`).
   */
  const handleUnread = useCallback((accountId: string, count: number) => {
    setUnread((prev) =>
      (prev[accountId] ?? 0) === count ? prev : { ...prev, [accountId]: count },
    );
  }, []);

  useEffect(() => {
    window.allchat.setBadge(totalUnread);
  }, [totalUnread]);

  const handleStatus = useCallback(
    (accountId: string, next: ConnectionStatus) => {
      setStatus((prev) => (prev[accountId] === next ? prev : { ...prev, [accountId]: next }));
    },
    [],
  );

  // --- Telegram bots ---
  useEffect(() => {
    const offMessage = window.allchat.telegram.onMessage((msg) => {
      setBotMessages((prev) => {
        const list = [...(prev[msg.accountId] ?? []), msg].slice(-MAX_FEED);
        return { ...prev, [msg.accountId]: list };
      });

      const account = accountsRef.current.find((a) => a.id === msg.accountId);
      if (account && !account.muted && !document.hasFocus()) {
        window.allchat.notify(
          `${account.name} · ${msg.chatTitle}`,
          msg.text.slice(0, 120),
          msg.accountId,
        );
      }
      setUnread((prev) =>
        msg.accountId === activeIdRef.current
          ? prev
          : { ...prev, [msg.accountId]: (prev[msg.accountId] ?? 0) + 1 },
      );
    });

    const offStatus = window.allchat.telegram.onStatus((next) => {
      setBotStatus((prev) => ({ ...prev, [next.accountId]: next }));
    });

    return () => {
      offMessage();
      offStatus();
    };
  }, []);

  // Religa os bots salvos quando o app abre.
  useEffect(() => {
    if (!ready) return;
    accounts
      .filter((a) => a.kind === 'telegram-bot' && a.botToken)
      .forEach((a) => {
        void window.allchat.telegram
          .start(a.id, a.botToken as string)
          .then((s) => setBotStatus((prev) => ({ ...prev, [a.id]: s })));
      });
    // Só no boot: reiniciar a cada mudança de `accounts` derrubaria o polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // --- Seleção de aba: zera as não lidas da conta aberta ---
  const selectAccount = useCallback(
    (id: string) => {
      setActiveAccount(id);
      setUnread((prev) => (prev[id] ? { ...prev, [id]: 0 } : prev));
    },
    [setActiveAccount],
  );

  // --- Eventos vindos do tray / main ---
  useEffect(() => {
    const offActivate = window.allchat.onActivateAccount(selectAccount);
    const offAdd = window.allchat.onOpenAddAccount(() => setAddOpen(true));
    return () => {
      offActivate();
      offAdd();
    };
  }, [selectAccount]);

  // --- Atalhos de teclado ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey) return;

      if (e.key >= '1' && e.key <= '9') {
        const index = Number(e.key) - 1;
        if (accounts[index]) {
          e.preventDefault();
          selectAccount(accounts[index].id);
        }
        return;
      }

      if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        setAddOpen(true);
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        const current = accounts.findIndex((a) => a.id === activeIdRef.current);
        const next = accounts[(current + (e.shiftKey ? -1 : 1) + accounts.length) % accounts.length];
        if (next) selectAccount(next.id);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [accounts, selectAccount]);

  const closeAccount = useCallback(
    async (id: string) => {
      const account = accounts.find((a) => a.id === id);
      if (!account) return;
      const ok = window.confirm(
        `Remover "${account.name}"?\n\nA sessão salva desta conta será apagada — será preciso autenticar de novo.`,
      );
      if (!ok) return;
      await removeAccount(id);
      setUnread((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
    [accounts, removeAccount],
  );

  const clearSession = useCallback(
    async (id: string) => {
      const account = accounts.find((a) => a.id === id);
      if (!account) return;
      const ok = window.confirm(
        `Desconectar "${account.name}"?\n\nOs dados de login desta conta serão apagados e um novo QR/login será pedido.`,
      );
      if (!ok) return;
      await window.allchat.session.clear(account.partition);
      // Remonta a webview para forçar o recarregamento com a sessão limpa.
      updateAccount(id, { partition: account.partition });
      setStatus((prev) => ({ ...prev, [id]: 'loading' }));
      window.location.reload();
    },
    [accounts, updateAccount],
  );

  const tabActions: TabActions = useMemo(
    () => ({
      onToggleMute: (id) =>
        updateAccount(id, { muted: !accounts.find((a) => a.id === id)?.muted }),
      onReload: (id) => controlsRef.current.get(id)?.reload(),
      onDevTools: (id) => controlsRef.current.get(id)?.openDevTools(),
      onClearSession: (id) => void clearSession(id),
      canControl: (id) => controlsRef.current.has(id),
    }),
    [accounts, updateAccount, clearSession],
  );

  if (!ready) {
    return (
      <div className="boot">
        <div className="boot__spinner" />
        <p>Carregando contas…</p>
      </div>
    );
  }

  return (
    <div className="app">
      <TitleBar
        connectedCount={connectedCount}
        totalUnread={totalUnread}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <TabBar
        accounts={accounts}
        activeId={activeId}
        unread={unread}
        status={status}
        actions={tabActions}
        onSelect={selectAccount}
        onClose={(id) => void closeAccount(id)}
        onReorder={reorderAccounts}
        onAdd={() => setAddOpen(true)}
      />

      <main className="workspace">
        <div className="stage">
          {accounts.length === 0 && (
            <div className="empty empty--stage">
              <h2>Nenhuma conta conectada</h2>
              <p>
                Adicione a primeira conta do WhatsApp Web ou do Telegram para
                começar. Cada conta roda numa sessão isolada — dá para usar
                vários números ao mesmo tempo.
              </p>
              <button className="btn btn--primary" onClick={() => setAddOpen(true)}>
                Adicionar conta
              </button>
            </div>
          )}

          {/* Todas as contas ficam montadas: as abas em segundo plano continuam
              recebendo mensagens e notificando. */}
          {accounts.map((account) => (
            <ErrorBoundary
              key={account.id}
              label={account.name}
              active={account.id === activeId}
            >
              {account.kind === 'telegram-bot' ? (
                <TelegramBotView
                  account={account}
                  active={account.id === activeId}
                  messages={botMessages[account.id] ?? []}
                  status={botStatus[account.id]}
                  onSaveToken={(id, token) => updateAccount(id, { botToken: token })}
                  onStart={(id) => {
                    const token = accounts.find((a) => a.id === id)?.botToken;
                    if (token) {
                      void window.allchat.telegram
                        .start(id, token)
                        .then((s) => setBotStatus((prev) => ({ ...prev, [id]: s })));
                    }
                  }}
                  onStop={(id) => {
                    void window.allchat.telegram.stop(id);
                    setBotStatus((prev) => ({
                      ...prev,
                      [id]: { accountId: id, running: false },
                    }));
                  }}
                  onSend={async (id, chatId, text) => {
                    await window.allchat.telegram.send(id, chatId, text);
                  }}
                />
              ) : (
                <WebviewHost
                  account={account}
                  active={account.id === activeId}
                  zoomFactor={settings.zoomFactor}
                  onStatus={handleStatus}
                  onUnread={handleUnread}
                  registerControls={registerControls}
                />
              )}
            </ErrorBoundary>
          ))}
        </div>
      </main>

      <AddAccountModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreate={(draft) => {
          const account = addAccount(draft);
          if (account.kind === 'telegram-bot' && account.botToken) {
            void window.allchat.telegram
              .start(account.id, account.botToken)
              .then((s) => setBotStatus((prev) => ({ ...prev, [account.id]: s })));
          }
        }}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={patchSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
