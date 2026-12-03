import { useEffect, useState } from 'react';
import {
  AccountKind,
  TAB_COLORS,
  WORKSPACE_ICONS,
} from '../../shared/types';
import type { AccountDraft } from '../state/useAppState';
import { IconChat, IconCheck, IconClose, IconSend, IconShield } from './Icons';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreate: (draft: AccountDraft) => void;
}

type Service = 'whatsapp' | 'telegram';

export default function AddAccountModal({ open, onClose, onCreate }: Props) {
  const [service, setService] = useState<Service>('whatsapp');
  const [telegramMode, setTelegramMode] =
    useState<Extract<AccountKind, 'telegram-web' | 'telegram-bot'>>('telegram-web');
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(TAB_COLORS[0]);
  const [icon, setIcon] = useState<string>(WORKSPACE_ICONS[0]);
  const [useProxy, setUseProxy] = useState(false);
  const [proxyRules, setProxyRules] = useState('');
  const [token, setToken] = useState('');

  useEffect(() => {
    if (!open) return;
    setService('whatsapp');
    setTelegramMode('telegram-web');
    setName('');
    setColor(TAB_COLORS[0]);
    setIcon(WORKSPACE_ICONS[0]);
    setUseProxy(false);
    setProxyRules('');
    setToken('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const kind: AccountKind = service === 'whatsapp' ? 'whatsapp' : telegramMode;
  const needsToken = kind === 'telegram-bot';
  const canSubmit = name.trim().length > 0 && (!needsToken || token.trim().length > 10);

  const submit = () => {
    if (!canSubmit) return;
    onCreate({
      kind,
      name: name.trim(),
      color,
      icon,
      botToken: needsToken ? token.trim() : undefined,
      proxy: useProxy && proxyRules.trim() ? { rules: proxyRules.trim() } : undefined,
    });
    onClose();
  };

  return (
    <div className="modal__backdrop" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Adicionar nova conexão"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="modal__head">
          <span className="modal__badge">+</span>
          <div>
            <h2>Adicionar Nova Conexão</h2>
            <p>Conecte uma instância do WhatsApp ou Telegram via sessão dedicada</p>
          </div>
          <button className="modal__close" onClick={onClose} aria-label="Fechar">
            <IconClose size={16} />
          </button>
        </header>

        <div className="segmented">
          <button
            className={service === 'whatsapp' ? 'is-active' : ''}
            onClick={() => setService('whatsapp')}
          >
            <IconChat size={15} /> WhatsApp Web (QR Code)
          </button>
          <button
            className={service === 'telegram' ? 'is-active' : ''}
            onClick={() => setService('telegram')}
          >
            <IconSend size={15} /> Telegram (Web ou Bot)
          </button>
        </div>

        <div className="modal__body">
          <div className="modal__form">
            <label className="field">
              <span>NOME CUSTOMIZADO DA CONTA</span>
              <input
                autoFocus
                placeholder="Comercial Matriz — WhatsApp"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
            </label>

            <div className="field">
              <span>COR DE IDENTIFICAÇÃO DA ABA</span>
              <div className="swatches">
                {TAB_COLORS.map((value) => (
                  <button
                    key={value}
                    className={`swatch ${color === value ? 'is-active' : ''}`}
                    style={{ background: value }}
                    onClick={() => setColor(value)}
                    aria-label={`Cor ${value}`}
                  />
                ))}
              </div>
            </div>

            <div className="field">
              <span>ÍCONE DO WORKSPACE</span>
              <div className="icons">
                {WORKSPACE_ICONS.map((value) => (
                  <button
                    key={value}
                    className={`iconpick ${icon === value ? 'is-active' : ''}`}
                    onClick={() => setIcon(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>

            {service === 'telegram' && (
              <div className="field">
                <span>MODO DE CONEXÃO</span>
                <div className="segmented segmented--sm">
                  <button
                    className={telegramMode === 'telegram-web' ? 'is-active' : ''}
                    onClick={() => setTelegramMode('telegram-web')}
                  >
                    Conta pessoal (Web)
                  </button>
                  <button
                    className={telegramMode === 'telegram-bot' ? 'is-active' : ''}
                    onClick={() => setTelegramMode('telegram-bot')}
                  >
                    Bot (token)
                  </button>
                </div>
              </div>
            )}

            {needsToken && (
              <label className="field">
                <span>TOKEN DO BOT (@BotFather)</span>
                <input
                  type="password"
                  placeholder="123456789:AAE…"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </label>
            )}

            <button
              className={`toggle ${useProxy ? 'is-on' : ''}`}
              onClick={() => setUseProxy((v) => !v)}
            >
              <IconShield size={15} />
              <span>Usar Proxy Dedicado</span>
              <i className="toggle__box">{useProxy && <IconCheck size={12} />}</i>
            </button>

            {useProxy && (
              <label className="field">
                <span>ENDEREÇO DO PROXY</span>
                <input
                  placeholder="http://usuario:senha@host:8080"
                  value={proxyRules}
                  onChange={(e) => setProxyRules(e.target.value)}
                />
              </label>
            )}
          </div>

          <aside className="modal__aside">
            {kind === 'whatsapp' && (
              <>
                <div className="qrframe">
                  <QrPlaceholder />
                </div>
                <h3>Escaneie o código para autenticar</h3>
                <ol>
                  <li>Abra o WhatsApp no celular</li>
                  <li>Vá em Aparelhos Conectados</li>
                  <li>Aponte a câmera para o QR desta aba</li>
                </ol>
                <p className="hint">
                  O QR real aparece na aba assim que a conta for criada — cada
                  conta usa uma sessão isolada.
                </p>
              </>
            )}

            {kind === 'telegram-web' && (
              <>
                <div className="qrframe qrframe--tg">
                  <IconSend size={48} />
                </div>
                <h3>Login no Telegram Web</h3>
                <ol>
                  <li>A aba abre o Telegram Web oficial</li>
                  <li>Informe o número e o código recebido no app</li>
                  <li>A sessão fica salva nesta conta</li>
                </ol>
              </>
            )}

            {kind === 'telegram-bot' && (
              <>
                <div className="qrframe qrframe--tg">
                  <IconBoltPlaceholder />
                </div>
                <h3>Conexão via Bot API</h3>
                <ol>
                  <li>Fale com @BotFather e crie um bot</li>
                  <li>Cole o token ao lado</li>
                  <li>As mensagens chegam em tempo real por long polling</li>
                </ol>
                <p className="hint">
                  A Bot API só enxerga conversas com o bot — para a sua conta
                  pessoal use o modo Web.
                </p>
              </>
            )}
          </aside>
        </div>

        <footer className="modal__foot">
          <button className="btn btn--ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn--primary" disabled={!canSubmit} onClick={submit}>
            <IconCheck size={15} /> Conectar Conta
          </button>
        </footer>
      </div>
    </div>
  );
}

function IconBoltPlaceholder() {
  return <span style={{ fontSize: 40 }}>🤖</span>;
}

/**
 * QR ilustrativo do card de instruções. O código real é renderizado pelo
 * próprio WhatsApp dentro da aba — este aqui é só enfeite, por isso o padrão
 * é determinístico e não codifica nada.
 */
function QrPlaceholder() {
  const modules = 21;
  const cells: JSX.Element[] = [];

  const inFinder = (x: number, y: number) =>
    [
      [0, 0],
      [modules - 7, 0],
      [0, modules - 7],
    ].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);

  for (let y = 0; y < modules; y++) {
    for (let x = 0; x < modules; x++) {
      if (inFinder(x, y)) continue;
      // Hash simples e estável: gera um padrão com cara de QR sem aleatoriedade.
      const on = ((x * 7 + y * 13 + ((x * y) % 5)) * 2654435761) % 11 < 5;
      if (on) {
        cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
      }
    }
  }

  const finder = (fx: number, fy: number) => (
    <g key={`f-${fx}-${fy}`}>
      <rect x={fx} y={fy} width="7" height="7" />
      <rect x={fx + 1} y={fy + 1} width="5" height="5" fill="#fff" />
      <rect x={fx + 2} y={fy + 2} width="3" height="3" />
    </g>
  );

  return (
    <svg
      viewBox={`-1 -1 ${modules + 2} ${modules + 2}`}
      width="140"
      height="140"
      fill="#0b141a"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {cells}
      {finder(0, 0)}
      {finder(modules - 7, 0)}
      {finder(0, modules - 7)}
    </svg>
  );
}
