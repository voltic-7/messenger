import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useChat } from '../../contexts/ChatContext';
import { ChatList } from '../ChatList';
import { getInitials, getAvatarColors } from '../../utils/formatters';
import {
  Key,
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
  const { openSavedMessages } = useChat();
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
              </div>
            </div>

            {/* Navigation Menu Items */}
            <div className="flex-1 py-2 overflow-y-auto space-y-0.5 text-sm">
              <button
                onClick={() => {
                  setIsDrawerOpen(false);
                  openSavedMessages();
                  onChatSelected?.();
                }}
                className="w-full px-4 py-3 text-left text-[#f5f5f5] hover:bg-[#202b36] flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <Bookmark className="w-5 h-5 text-[#3390ec]" />
                <span>Избранное</span>
              </button>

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
              <span className="text-[#f5f5f5] font-medium">messenger</span>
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
          <div className="flex flex-col items-center justify-center py-6 px-4">
            <div
              className={`w-20 h-20 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white font-bold text-2xl shadow-lg mb-4 ring-4 ring-[#242f3d]`}
            >
              {getInitials(user?.username)}
            </div>
            <h4 className="text-xl font-semibold text-white">@{user?.username}</h4>
          </div>
        </Modal>
      )}
    </aside>
  );
};
