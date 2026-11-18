import React from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatProvider } from './contexts/ChatContext';
import { Auth } from './components/Auth';
import { MainLayout } from './components/layout/MainLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import logoUrl from './assets/logo.png';

const MessengerContent: React.FC = () => {
  const { user, isInitializing } = useAuth();

  if (isInitializing) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#0b0f19] text-[#f8fafc] select-none">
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

  if (!user) {
    return <Auth />;
  }

  return (
    <ChatProvider>
      <MainLayout />
    </ChatProvider>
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
