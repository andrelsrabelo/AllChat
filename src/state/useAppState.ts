import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Account,
  AppSettings,
  DEFAULT_SETTINGS,
  TAB_COLORS,
  WORKSPACE_ICONS,
} from '../../shared/types';

export type AccountDraft = Pick<Account, 'kind' | 'name' | 'color' | 'icon'> &
  Partial<Pick<Account, 'proxy' | 'botToken' | 'startUrl'>>;

function newId(): string {
  return `acc_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export function useAppState() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const hydrated = useRef(false);

  useEffect(() => {
    void (async () => {
      const [savedAccounts, savedSettings] = await Promise.all([
        window.allchat.accounts.get(),
        window.allchat.settings.get(),
      ]);
      setAccounts(savedAccounts);
      setSettings({
        ...savedSettings,
        activeAccountId:
          savedSettings.activeAccountId &&
          savedAccounts.some((a) => a.id === savedSettings.activeAccountId)
            ? savedSettings.activeAccountId
            : (savedAccounts[0]?.id ?? null),
      });
      hydrated.current = true;
      setReady(true);
    })();
  }, []);

  // Persistência: só grava depois da hidratação, para não zerar o arquivo
  // com o estado vazio do primeiro render.
  useEffect(() => {
    if (!hydrated.current) return;
    void window.allchat.accounts.set(accounts);
  }, [accounts]);

  useEffect(() => {
    if (!hydrated.current) return;
    void window.allchat.settings.set(settings);
  }, [settings]);

  const addAccount = useCallback((draft: AccountDraft): Account => {
    const id = newId();
    const account: Account = {
      id,
      kind: draft.kind,
      name: draft.name.trim() || 'Nova conta',
      color: draft.color || TAB_COLORS[0],
      icon: draft.icon || WORKSPACE_ICONS[0],
      partition: `persist:${id}`,
      order: Number.MAX_SAFE_INTEGER,
      muted: false,
      createdAt: Date.now(),
      proxy: draft.proxy,
      botToken: draft.botToken,
      startUrl: draft.startUrl,
    };

    setAccounts((prev) =>
      [...prev, account].map((a, index) => ({ ...a, order: index })),
    );
    setSettings((prev) => ({ ...prev, activeAccountId: id }));
    void window.allchat.session.prepare(account);
    return account;
  }, []);

  const updateAccount = useCallback(
    (id: string, patch: Partial<Account>) => {
      setAccounts((prev) =>
        prev.map((a) => {
          if (a.id !== id) return a;
          const next = { ...a, ...patch };
          if (patch.proxy !== undefined) void window.allchat.session.prepare(next);
          return next;
        }),
      );
    },
    [],
  );

  const removeAccount = useCallback(async (id: string) => {
    const target = accounts.find((a) => a.id === id);
    if (target) {
      if (target.kind === 'telegram-bot') await window.allchat.telegram.stop(id);
      await window.allchat.session.clear(target.partition);
    }

    setAccounts((prev) => {
      const next = prev
        .filter((a) => a.id !== id)
        .map((a, index) => ({ ...a, order: index }));
      setSettings((s) => ({
        ...s,
        activeAccountId:
          s.activeAccountId === id ? (next[0]?.id ?? null) : s.activeAccountId,
      }));
      return next;
    });
  }, [accounts]);

  /** Move a aba `fromIndex` para `toIndex` (drag-and-drop da barra de abas). */
  const reorderAccounts = useCallback((fromIndex: number, toIndex: number) => {
    setAccounts((prev) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next.map((a, index) => ({ ...a, order: index }));
    });
  }, []);

  const setActiveAccount = useCallback((id: string | null) => {
    setSettings((prev) => ({ ...prev, activeAccountId: id }));
  }, []);

  const patchSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    ready,
    accounts,
    settings,
    addAccount,
    updateAccount,
    removeAccount,
    reorderAccounts,
    setActiveAccount,
    patchSettings,
  };
}
