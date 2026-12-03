import { useEffect, useRef, useState, type FC } from 'react';
import {
  Account,
  ConnectionStatus,
  BROWSER_UA,
  startUrlFor,
} from '../../shared/types';
import type { WebviewProps, WebviewTag } from '../global';

/** Ações da webview expostas para o menu de contexto da aba. */
export interface WebviewControls {
  reload: () => void;
  openDevTools: () => void;
}

interface Props {
  account: Account;
  active: boolean;
  zoomFactor: number;
  onStatus: (accountId: string, status: ConnectionStatus) => void;
  onUnread: (accountId: string, count: number) => void;
  registerControls: (accountId: string, controls: WebviewControls | null) => void;
}

/** Tag `<webview>` do Electron com os atributos que o React não conhece. */
const WebView = 'webview' as unknown as FC<WebviewProps>;

/** Lê o contador de não lidas do título da página: "(3) WhatsApp". */
function unreadFromTitle(title: string): number {
  const match = title.match(/^\((\d+)\+?\)/);
  return match ? Number(match[1]) : 0;
}

/**
 * Detecta se a página está na tela de QR Code / login.
 * Roda dentro do guest, então precisa ser uma expressão autocontida.
 */
const DETECT_LOGIN = `(() => {
  const qr = document.querySelector(
    'canvas[aria-label*="scan" i], [data-testid="qrcode"], [data-ref], .qr-container, .qr-outer'
  );
  const loggedIn = document.querySelector(
    '#pane-side, [data-testid="chat-list"], .chatlist, .tabs-container'
  );
  if (loggedIn) return 'connected';
  if (qr) return 'awaiting-qr';
  return 'loading';
})()`;

export default function WebviewHost({
  account,
  active,
  zoomFactor,
  onStatus,
  onUnread,
  registerControls,
}: Props) {
  const ref = useRef<WebviewTag | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('loading');
  // A webview só aceita chamadas (setZoomFactor, setAudioMuted, executeJavaScript)
  // depois de anexada e com `dom-ready` disparado; antes disso elas lançam.
  const [domReady, setDomReady] = useState(false);

  useEffect(() => {
    const view = ref.current;
    if (!view) return;

    const report = (next: ConnectionStatus) => {
      setStatus(next);
      onStatus(account.id, next);
    };

    const probe = async () => {
      try {
        const result = (await view.executeJavaScript(DETECT_LOGIN)) as string;
        report(result as ConnectionStatus);
      } catch {
        // A página pode estar navegando — a próxima sondagem resolve.
      }
    };

    const onStartLoading = () => report('loading');
    const onDomReady = () => {
      setDomReady(true);
      view.setZoomFactor(zoomFactor);
      view.setAudioMuted(account.muted);
      setFailure(null);
      void probe();
    };
    const onStopLoading = () => void probe();
    const onTitle = (e: Event) => {
      const title = (e as Event & { title: string }).title ?? '';
      onUnread(account.id, unreadFromTitle(title));
    };
    const onFail = (e: Event) => {
      const detail = e as Event & { errorCode: number; errorDescription: string };
      // -3 = ABORTED, disparado em navegações internas normais.
      if (detail.errorCode === -3) return;
      setFailure(detail.errorDescription || `erro ${detail.errorCode}`);
      report('error');
    };

    view.addEventListener('did-start-loading', onStartLoading);
    view.addEventListener('dom-ready', onDomReady);
    view.addEventListener('did-stop-loading', onStopLoading);
    view.addEventListener('page-title-updated', onTitle);
    view.addEventListener('did-fail-load', onFail);

    // O WhatsApp troca de tela sem navegar (SPA); sondamos periodicamente.
    const timer = window.setInterval(() => {
      if (domReady) void probe();
    }, 5000);

    return () => {
      window.clearInterval(timer);
      view.removeEventListener('did-start-loading', onStartLoading);
      view.removeEventListener('dom-ready', onDomReady);
      view.removeEventListener('did-stop-loading', onStopLoading);
      view.removeEventListener('page-title-updated', onTitle);
      view.removeEventListener('did-fail-load', onFail);
    };
  }, [account.id, account.muted, zoomFactor, domReady, onStatus, onUnread]);

  useEffect(() => {
    if (!domReady) return;
    ref.current?.setAudioMuted(account.muted);
  }, [account.muted, domReady]);

  useEffect(() => {
    if (!domReady) return;
    ref.current?.setZoomFactor(zoomFactor);
  }, [zoomFactor, domReady]);

  // Publica as ações assim que a webview aceita chamadas; o menu de contexto
  // da aba as consome no lugar da antiga barra de ferramentas.
  useEffect(() => {
    if (!domReady) {
      registerControls(account.id, null);
      return;
    }
    registerControls(account.id, {
      reload: () => ref.current?.reload(),
      openDevTools: () => ref.current?.openDevTools(),
    });
    return () => registerControls(account.id, null);
  }, [account.id, domReady, registerControls]);

  return (
    <section
      className={`viewport ${active ? 'viewport--active' : 'viewport--hidden'}`}
      aria-hidden={!active}
    >
      {/* Sem barra de título: a aba já identifica a conta. Só uma falha de
          carregamento merece ocupar espaço na tela. */}
      {status === 'error' && (
        <div className="loadfail">
          <h2>{account.name} não carregou</h2>
          <p>{failure ?? 'Verifique a conexão ou o proxy configurado.'}</p>
          <button className="btn btn--primary" onClick={() => ref.current?.reload()}>
            Tentar de novo
          </button>
        </div>
      )}

      <WebView
        ref={ref}
        className="viewport__web"
        src={startUrlFor(account)}
        partition={account.partition}
        useragent={BROWSER_UA}
        allowpopups="true"
        webpreferences="contextIsolation=yes,nodeIntegration=no"
      />
    </section>
  );
}
