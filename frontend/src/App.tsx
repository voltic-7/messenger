import React, { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatProvider } from './contexts/ChatContext';
import { Auth } from './components/Auth';
import { MainLayout } from './components/layout/MainLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import logoUrl from './assets/logo.png';

const InsecureOriginBanner: React.FC = () => {
  const [dismissed, setDismissed] = useState(false);
  const isInsecure =
    typeof window !== 'undefined' &&
    window.isSecureContext === false &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  if (!isInsecure || dismissed) return null;

  return (
    <div className="bg-amber-500/20 border-b border-amber-500/40 px-3 py-2 text-amber-200 text-xs flex items-center justify-between z-50 shrink-0">
      <div className="flex items-center gap-2 min-w-0 pr-2">
        <span className="shrink-0 text-sm">⚠️</span>
        <span className="leading-tight">
          HTTP в локальной сети: браузер блокирует Web Crypto API. Для работы шифрования откройте через HTTPS или настройте флаг в браузере.
        </span>
      </div>
      <button
        onClick={() => setDismissed(true)}
        className="px-2 py-1 rounded text-[11px] bg-amber-500/30 hover:bg-amber-500/50 text-amber-100 shrink-0 cursor-pointer ml-1"
      >
        Закрыть
      </button>
    </div>
  );
};

const MessengerContent: React.FC = () => {
  const { user, isInitializing } = useAuth();

  if (isInitializing) {
    return (
      <div className="h-screen h-[100dvh] w-full max-w-full flex flex-col items-center justify-center bg-[#0b0f19] text-[#f8fafc] select-none">
        <div className="w-16 h-16 rounded-full overflow-hidden mb-4 animate-pulse select-none">
          <img src={logoUrl} alt="Messenger Logo" className="w-full h-full object-cover" />
        </div>
        <p className="text-base font-medium tracking-wide text-[#f8fafc]">
          messenger
        </p>
        <p className="text-xs text-[#94a3b8] mt-1">Загрузка...</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col overflow-hidden">
      <InsecureOriginBanner />
      {!user ? (
        <Auth />
      ) : (
        <ChatProvider>
          <MainLayout />
        </ChatProvider>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MessengerContent />
      </AuthProvider>
    </ErrorBoundary>
  );
};

export default App;
