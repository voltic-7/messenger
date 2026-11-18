import React from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatProvider } from './contexts/ChatContext';
import { Auth } from './components/Auth';
import { MainLayout } from './components/layout/MainLayout';
import { ErrorBoundary } from './components/ErrorBoundary';

const MessengerContent: React.FC = () => {
  const { user, isInitializing } = useAuth();

  if (isInitializing) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#0e1621] text-white select-none">
        <div className="w-16 h-16 rounded-full bg-[#3390ec] flex items-center justify-center text-white mb-4 shadow-lg shadow-[#3390ec]/30 animate-pulse">
          <svg className="w-8 h-8 -rotate-12 ml-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="22" y1="2" x2="11" y2="13"></line>
            <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
          </svg>
        </div>
        <p className="text-base font-medium tracking-wide text-[#f5f5f5]">
          messenger
        </p>
        <p className="text-xs text-[#708499] mt-1">Загрузка...</p>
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
