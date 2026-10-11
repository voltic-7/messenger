import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useWebSocket } from '../../hooks/useWebSocket';
import { ChatList } from '../ChatList';
import { getInitials, getAvatarColors } from '../../utils/formatters';
import {
  Key,
  Shield,
  LogOut,
  X,
  Bookmark,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

interface SidebarProps {
  onChatSelected?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onChatSelected }) => {
  const { user, logout } = useAuth();
  const { isConnected } = useWebSocket();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const colors = getAvatarColors(user?.username);

  return (
    <aside className="w-full md:w-80 lg:w-[380px] h-full flex flex-col bg-[#17212b] border-r border-[#101921] z-20 shrink-0 select-none">
      {/* Telegram Main Chat List Container (Handles search, tabs, chats, and FAB) */}
      <div className="flex-1 overflow-hidden flex flex-col">
        <ChatList
          onChatSelected={onChatSelected}
          onOpenDrawer={() => setIsDrawerOpen(true)}
        />
      </div>

      {/* Telegram Slide-out Drawer */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setIsDrawerOpen(false)}
          />

          {/* Drawer Menu Panel */}
          <div className="relative w-72 max-w-[80vw] h-full bg-[#17212b] border-r border-[#101921] shadow-2xl flex flex-col z-50 animate-drawer-in select-none">
            {/* User Profile Banner (Telegram Style) */}
            <div className="p-4 bg-[#242f3d] border-b border-[#101921] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                {/* Round Avatar */}
                <div
                  className={`w-14 h-14 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white font-bold text-lg shadow-md`}
                >
                  {getInitials(user?.username)}
                </div>
                <button
                  onClick={() => setIsDrawerOpen(false)}
                  className="p-1.5 text-[#708499] hover:text-white rounded-full hover:bg-[#17212b] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <h3 className="text-base font-semibold text-white truncate">
                  @{user?.username}
                </h3>
                <p className="text-xs text-[#3390ec] font-medium flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isConnected ? 'bg-[#4fae6a]' : 'bg-amber-400'
                    }`}
                  />
                  <span>{isConnected ? 'В сети (WS подключен)' : 'Переподключение...'}</span>
                </p>
              </div>
            </div>

            {/* Navigation Menu Items */}
            <div className="flex-1 py-2 overflow-y-auto space-y-0.5 text-sm">
              <button
                onClick={() => {
                  setIsDrawerOpen(false);
                  setShowProfileModal(true);
                }}
                className="w-full px-4 py-3 text-left text-[#f5f5f5] hover:bg-[#202b36] flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <Key className="w-5 h-5 text-[#3390ec]" />
                <span>Мой профиль</span>
              </button>

              <button
                onClick={() => {
                  setIsDrawerOpen(false);
                  alert('Раздел "Избранное"');
                }}
                className="w-full px-4 py-3 text-left text-[#f5f5f5] hover:bg-[#202b36] flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <Bookmark className="w-5 h-5 text-[#708499]" />
                <span>Избранное</span>
              </button>

              <button
                onClick={() => {
                  setIsDrawerOpen(false);
                  setShowProfileModal(true);
                }}
                className="w-full px-4 py-3 text-left text-[#f5f5f5] hover:bg-[#202b36] flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <Shield className="w-5 h-5 text-[#3390ec]" />
                <span>Настройки</span>
              </button>

              <div className="my-2 border-t border-[#101921]" />

              <button
                onClick={logout}
                className="w-full px-4 py-3 text-left text-rose-400 hover:bg-[#202b36] flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-5 h-5 text-rose-400" />
                <span>Выйти из аккаунта</span>
              </button>
            </div>

            {/* Drawer Footer Info */}
            <div className="p-3 border-t border-[#101921] bg-[#121921] text-[12px] text-[#708499] flex flex-col gap-0.5">
              <span className="text-[#f5f5f5] font-medium">Telegram Web</span>
              <span className="text-[11px]">Версия 1.0.0</span>
            </div>
          </div>
        </div>
      )}

      {/* Profile Modal */}
      {showProfileModal && (
        <Modal
          isOpen={showProfileModal}
          onClose={() => setShowProfileModal(false)}
          title="Мой профиль"
          subtitle="Информация об учетной записи"
          footer={
            <Button variant="primary" onClick={() => setShowProfileModal(false)}>
              Готово
            </Button>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-[#242f3d] border border-[#101921]">
              <div
                className={`w-14 h-14 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white font-bold text-lg shadow-md`}
              >
                {getInitials(user?.username)}
              </div>
              <div>
                <h4 className="text-base font-semibold text-white">@{user?.username}</h4>
                <p className="text-[#3390ec] text-[12px] font-medium mt-0.5">
                  в сети
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-[#242f3d] rounded-xl border border-[#101921] space-y-3">
              <div>
                <label className="text-[11px] font-medium text-[#708499] block mb-0.5">
                  Имя пользователя
                </label>
                <p className="text-sm font-medium text-[#f5f5f5]">@{user?.username}</p>
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#708499] block mb-0.5">
                  О себе
                </label>
                <p className="text-xs text-[#f5f5f5]">На связи в Telegram</p>
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#708499] block mb-0.5">
                  Статус аккаунта
                </label>
                <p className="text-xs text-[#4fae6a] font-medium">Активен</p>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </aside>
  );
};
