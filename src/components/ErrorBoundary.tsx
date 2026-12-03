import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  label: string;
  active: boolean;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Isola cada conta. Sem isso, um erro na webview de uma conta derruba a árvore
 * inteira do React e o app fica com a tela em branco.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.label}]`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div
        className={`viewport ${
          this.props.active ? 'viewport--active' : 'viewport--hidden'
        }`}
      >
        <div className="empty empty--stage">
          <h2>{this.props.label} falhou</h2>
          <p>{this.state.error.message}</p>
          <button
            className="btn btn--primary"
            onClick={() => this.setState({ error: null })}
          >
            Tentar de novo
          </button>
        </div>
      </div>
    );
  }
}
