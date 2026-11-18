import React, { useState } from 'react';
import { LoginForm } from './auth/LoginForm';
import { RegisterForm } from './auth/RegisterForm';
import { Send } from 'lucide-react';

export const Auth: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 telegram-wallpaper select-none">
      <div className="relative w-full max-w-md">
        {/* Telegram Card */}
        <div className="bg-[#17212b] rounded-2xl p-6 sm:p-8 shadow-2xl border border-[#101921]">
          {/* Telegram Logo & Header */}
          {/* Telegram Logo & Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-[#3390ec] text-white mb-4 shadow-lg shadow-[#3390ec]/30">
              <Send className="w-10 h-10 ml-1.5 -rotate-12" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              messenger
            </h1>
            <p className="text-sm text-[#708499] mt-1">
              {activeTab === 'register'
                ? 'Зарегистрируйтесь, чтобы начать общение'
                : 'Войдите, чтобы начать общение'}
            </p>
          </div>

          {/* Navigation Tabs */}
          <div className="flex p-1 bg-[#242f3d] rounded-xl mb-6 border border-[#101921]">
            <button
              onClick={() => setActiveTab('login')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all duration-150 cursor-pointer ${
                activeTab === 'login'
                  ? 'bg-[#3390ec] text-white shadow-sm'
                  : 'text-[#708499] hover:text-[#f5f5f5]'
              }`}
            >
              Вход
            </button>
            <button
              onClick={() => setActiveTab('register')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all duration-150 cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-[#3390ec] text-white shadow-sm'
                  : 'text-[#708499] hover:text-[#f5f5f5]'
              }`}
            >
              Регистрация
            </button>
          </div>

          {/* Forms */}
          {activeTab === 'login' ? (
            <LoginForm onSwitchToRegister={() => setActiveTab('register')} />
          ) : (
            <RegisterForm onSwitchToLogin={() => setActiveTab('login')} />
          )}
        </div>
      </div>
    </div>
  );
};
