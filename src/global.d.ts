import type React from 'react';
import type { AllChatApi } from '../electron/preload';

/** Subconjunto da API de `<webview>` que o app realmente usa. */
export interface WebviewTag extends HTMLElement {
  src: string;
  getURL(): string;
  getTitle(): string;
  isLoading(): boolean;
  reload(): void;
  stop(): void;
  goBack(): void;
  canGoBack(): boolean;
  loadURL(url: string): Promise<void>;
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
  openDevTools(): void;
  closeDevTools(): void;
  setZoomFactor(factor: number): void;
  setAudioMuted(muted: boolean): void;
  isAudioMuted(): boolean;
  getWebContentsId(): number;
}

declare global {
  interface Window {
    allchat: AllChatApi;
  }
}

/**
 * O @types/react já declara `webview` com `WebViewHTMLAttributes`, que não
 * cobre os atributos do Electron (`partition`, `useragent`, `webpreferences`).
 * Em vez de brigar com esse tipo, `WebviewHost` renderiza a tag por um
 * componente tipado com estas props.
 */
export interface WebviewProps
  extends React.HTMLAttributes<HTMLElement> {
  src: string;
  partition: string;
  useragent?: string;
  allowpopups?: string;
  webpreferences?: string;
  preload?: string;
  ref?: React.Ref<WebviewTag>;
}

export {};
