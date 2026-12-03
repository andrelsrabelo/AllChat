import { useEffect, useState } from 'react';
import {
  IconChat,
  IconClose,
  IconMaximize,
  IconMinimize,
  IconRestore,
  IconSettings,
} from './Icons';

interface Props {
  connectedCount: number;
  totalUnread: number;
  onOpenSettings: () => void;
}

export default function TitleBar({
  connectedCount,
  totalUnread,
  onOpenSettings,
}: Props) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    void window.allchat.window.isMaximized().then(setMaximized);
    return window.allchat.window.onMaximizedChange(setMaximized);
  }, []);

  return (
    <header className="titlebar">
      <div className="titlebar__brand">
        <span className="titlebar__logo">
          <IconChat size={15} />
        </span>
        <span className="titlebar__title">WhatsApp &amp; Telegram Manager</span>
      </div>

      <div className="titlebar__status no-drag">
        <span className="pill pill--ok">
          <i className="dot" /> {connectedCount} conectada
          {connectedCount === 1 ? '' : 's'}
        </span>
        {totalUnread > 0 && (
          <span className="pill pill--accent">{totalUnread} não lidas</span>
        )}
      </div>

      <div className="titlebar__controls no-drag">
        <button
          className="winbtn"
          title="Configurações"
          onClick={onOpenSettings}
        >
          <IconSettings size={14} />
        </button>
        <button
          className="winbtn"
          title="Minimizar"
          onClick={() => window.allchat.window.minimize()}
        >
          <IconMinimize />
        </button>
        <button
          className="winbtn"
          title={maximized ? 'Restaurar' : 'Maximizar'}
          onClick={() => window.allchat.window.toggleMaximize()}
        >
          {maximized ? <IconRestore /> : <IconMaximize />}
        </button>
        <button
          className="winbtn winbtn--danger"
          title="Fechar"
          onClick={() => window.allchat.window.close()}
        >
          <IconClose />
        </button>
      </div>
    </header>
  );
}
