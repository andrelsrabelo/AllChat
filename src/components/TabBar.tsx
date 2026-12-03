import { useEffect, useState } from 'react';
import { Account, ConnectionStatus } from '../../shared/types';
import { IconClose, IconPlus } from './Icons';

export interface TabActions {
  onToggleMute: (id: string) => void;
  onReload: (id: string) => void;
  onDevTools: (id: string) => void;
  onClearSession: (id: string) => void;
  canControl: (id: string) => boolean;
}

interface Props {
  accounts: Account[];
  activeId: string | null;
  unread: Record<string, number>;
  status: Record<string, ConnectionStatus>;
  actions: TabActions;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onAdd: () => void;
}

interface MenuState {
  accountId: string;
  x: number;
  y: number;
}

export default function TabBar({
  accounts,
  activeId,
  unread,
  status,
  actions,
  onSelect,
  onClose,
  onReorder,
  onAdd,
}: Props) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  // Qualquer clique, rolagem ou Esc fecha o menu — comportamento padrão de
  // menu de contexto, e evita que ele fique órfão sobre a webview.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const finishDrag = () => {
    if (dragIndex !== null && overIndex !== null && dragIndex !== overIndex) {
      onReorder(dragIndex, overIndex);
    }
    setDragIndex(null);
    setOverIndex(null);
  };

  const menuAccount = menu
    ? (accounts.find((a) => a.id === menu.accountId) ?? null)
    : null;

  return (
    <nav className="tabbar">
      <div className="tabbar__scroll">
        {accounts.map((account, index) => {
          const count = unread[account.id] ?? 0;
          const state = status[account.id] ?? 'idle';

          return (
            <div
              key={account.id}
              className={[
                'tab',
                account.id === activeId ? 'tab--active' : '',
                overIndex === index && dragIndex !== index ? 'tab--dropzone' : '',
                dragIndex === index ? 'tab--dragging' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{ '--tab-color': account.color } as React.CSSProperties}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => {
                e.preventDefault();
                setOverIndex(index);
              }}
              onDragEnd={finishDrag}
              onDrop={(e) => {
                e.preventDefault();
                finishDrag();
              }}
              onClick={() => onSelect(account.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                onSelect(account.id);
                setMenu({ accountId: account.id, x: e.clientX, y: e.clientY });
              }}
              onAuxClick={(e) => {
                // Botão do meio fecha a aba, como num navegador.
                if (e.button === 1) onClose(account.id);
              }}
              title={`${account.name} — ${labelForStatus(state)}`}
            >
              <span className="tab__name">{account.name}</span>

              {count > 0 && (
                <span className="tab__badge">{count > 99 ? '99+' : count}</span>
              )}

              <span
                className={`tab__state tab__state--${state}`}
                title={labelForStatus(state)}
              />

              <button
                className="tab__close"
                title="Remover conta"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(account.id);
                }}
              >
                <IconClose size={12} />
              </button>
            </div>
          );
        })}

        <button className="tab tab--add" onClick={onAdd} title="Adicionar conta">
          <IconPlus size={15} />
          <span>Nova Conta</span>
        </button>
      </div>

      {menu && menuAccount && (
        <div
          className="ctxmenu"
          style={{ left: menu.x, top: menu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              actions.onToggleMute(menuAccount.id);
              setMenu(null);
            }}
          >
            {menuAccount.muted ? 'Ativar som' : 'Silenciar'}
          </button>

          {menuAccount.kind !== 'telegram-bot' && (
            <>
              <button
                disabled={!actions.canControl(menuAccount.id)}
                onClick={() => {
                  actions.onReload(menuAccount.id);
                  setMenu(null);
                }}
              >
                Recarregar
              </button>
              <button
                disabled={!actions.canControl(menuAccount.id)}
                onClick={() => {
                  actions.onDevTools(menuAccount.id);
                  setMenu(null);
                }}
              >
                DevTools da conta
              </button>
              <hr />
              <button
                className="is-danger"
                onClick={() => {
                  actions.onClearSession(menuAccount.id);
                  setMenu(null);
                }}
              >
                Desconectar (novo QR)
              </button>
            </>
          )}

          <button
            className="is-danger"
            onClick={() => {
              onClose(menuAccount.id);
              setMenu(null);
            }}
          >
            Remover conta
          </button>
        </div>
      )}
    </nav>
  );
}

function labelForStatus(state: ConnectionStatus): string {
  switch (state) {
    case 'connected':
      return 'Conectado';
    case 'loading':
      return 'Carregando…';
    case 'awaiting-qr':
      return 'Aguardando QR Code';
    case 'error':
      return 'Erro de conexão';
    default:
      return 'Inativo';
  }
}
