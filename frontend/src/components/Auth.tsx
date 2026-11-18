import React, { useState } from 'react';
import { LoginForm } from './auth/LoginForm';
import { RegisterForm } from './auth/RegisterForm';
import logoUrl from '../assets/logo.png';

export const Auth: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 messenger-wallpaper select-none">
      <div className="relative w-full max-w-md">
        {/* Auth Card */}
        <div className="bg-[#0f172a] rounded-2xl p-6 sm:p-8 shadow-2xl shadow-black/60 border border-[#1e293b]">
          {/* Logo & Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full overflow-hidden mb-4 select-none">
              <img src={logoUrl} alt="Messenger Logo" className="w-full h-full object-cover" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#f8fafc]">
              messenger
            </h1>
            <p className="text-sm text-[#94a3b8] mt-1">
              {activeTab === 'register'
                ? 'Зарегистрируйтесь, чтобы начать общение'
                : 'Войдите, чтобы начать общение'}
            </p>
          </div>

          {/* Navigation Tabs */}
          <div className="flex p-1 bg-[#17223b] rounded-xl mb-6 border border-[#1e293b]">
            <button
              onClick={() => setActiveTab('login')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all duration-150 cursor-pointer ${
                activeTab === 'login'
                  ? 'bg-[#0066ff] text-white shadow-sm'
                  : 'text-[#94a3b8] hover:text-[#f8fafc]'
              }`}
            >
              Вход
            </button>
            <button
              onClick={() => setActiveTab('register')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all duration-150 cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-[#0066ff] text-white shadow-sm'
                  : 'text-[#94a3b8] hover:text-[#f8fafc]'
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
