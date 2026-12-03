import { AppSettings } from '../../shared/types';
import { IconCheck, IconClose } from './Icons';

interface Props {
  open: boolean;
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}

export default function SettingsModal({
  open,
  settings,
  onChange,
  onClose,
}: Props) {
  if (!open) return null;

  const rows: Array<{
    key: keyof Pick<
      AppSettings,
      'notifications' | 'minimizeToTray' | 'startMinimized'
    >;
    label: string;
    hint: string;
  }> = [
    {
      key: 'notifications',
      label: 'Notificações do Windows',
      hint: 'Permite que WhatsApp e Telegram mostrem os avisos deles. Desligar bloqueia todas as contas; para silenciar só uma, use o botão direito na aba.',
    },
    {
      key: 'minimizeToTray',
      label: 'Minimizar para a bandeja',
      hint: 'Fechar a janela mantém o app rodando ao lado do relógio.',
    },
    {
      key: 'startMinimized',
      label: 'Iniciar minimizado',
      hint: 'Abre direto na bandeja, sem mostrar a janela.',
    },
  ];

  return (
    <div className="modal__backdrop" onMouseDown={onClose}>
      <div
        className="modal modal--sm"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="modal__head">
          <span className="modal__badge">⚙</span>
          <div>
            <h2>Configurações</h2>
            <p>Preferências do aplicativo</p>
          </div>
          <button className="modal__close" onClick={onClose} aria-label="Fechar">
            <IconClose size={16} />
          </button>
        </header>

        <div className="settings">
          {rows.map((row) => (
            <button
              key={row.key}
              className={`toggle ${settings[row.key] ? 'is-on' : ''}`}
              onClick={() => onChange({ [row.key]: !settings[row.key] })}
            >
              <span className="toggle__text">
                <strong>{row.label}</strong>
                <small>{row.hint}</small>
              </span>
              <i className="toggle__box">
                {settings[row.key] && <IconCheck size={12} />}
              </i>
            </button>
          ))}

          <label className="field">
            <span>ZOOM DAS CONTAS ({Math.round(settings.zoomFactor * 100)}%)</span>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={settings.zoomFactor}
              onChange={(e) => onChange({ zoomFactor: Number(e.target.value) })}
            />
          </label>
        </div>

        <footer className="modal__foot">
          <button className="btn btn--primary" onClick={onClose}>
            Fechar
          </button>
        </footer>
      </div>
    </div>
  );
}
