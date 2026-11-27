import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { createLogger } from '../utils/logger';

const log = createLogger('UI');

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    log.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#0e1621] text-white p-6 select-none">
          <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-4 shadow-xl">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-semibold text-[#f8fafc] mb-2">
            Что-то пошло не так
          </h2>
          <p className="text-sm text-[#94a3b8] max-w-sm text-center mb-6 leading-relaxed">
            Произошла непредвиденная ошибка интерфейса. Пожалуйста, обновите страницу.
          </p>
          <button
            onClick={this.handleReload}
            className="px-5 py-2.5 bg-[#0066ff] hover:bg-[#0052cc] text-white text-sm font-medium rounded-xl flex items-center gap-2 transition-colors cursor-pointer shadow-md shadow-[#0066ff]/20"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Обновить страницу</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
