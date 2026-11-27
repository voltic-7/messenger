import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { ChatList } from '../ChatList';
import { getInitials, getAvatarColors } from '../../utils/formatters';
import {
  Key,
  LogOut,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import logoUrl from '../../assets/logo.png';

interface SidebarProps {
  onChatSelected?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onChatSelected }) => {
  const { user, logout } = useAuth();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const closeDrawer = () => {
    setIsDrawerOpen(false);
    if (window.history.state?.view === 'drawer') {
      window.history.back();
    }
  };

  React.useEffect(() => {
    if (!isDrawerOpen) return;
    window.history.pushState({ app: 'messenger', view: 'drawer' }, '');
    const handleDrawerPop = () => {
      setIsDrawerOpen(false);
    };
    window.addEventListener('popstate', handleDrawerPop, { once: true });
    return () => {
      window.removeEventListener('popstate', handleDrawerPop);
    };
  }, [isDrawerOpen]);

  const colors = getAvatarColors(user?.username);

  return (
    <aside className="w-full h-full flex flex-col bg-[#0f172a] border-r border-[#1e293b] z-20 select-none">
      <div className="flex-1 overflow-hidden flex flex-col">
        <ChatList
          onChatSelected={onChatSelected}
          onOpenDrawer={() => setIsDrawerOpen(true)}
        />
      </div>

      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={closeDrawer}
          />

          <div className="relative w-72 max-w-[85vw] h-full bg-[#0f172a] border-r border-[#1e293b] shadow-2xl flex flex-col z-50 animate-drawer-in select-none pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
            <div className="p-4 bg-[#17223b] border-b border-[#1e293b] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <div
                  className={`w-14 h-14 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white font-bold text-lg shadow-md`}
                >
                  {getInitials(user?.username)}
                </div>
                <button
                  onClick={closeDrawer}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#94a3b8] hover:text-white rounded-full hover:bg-[#1e293b] transition-colors cursor-pointer"
                  aria-label="Закрыть меню"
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

            <div className="flex-1 py-2 overflow-y-auto space-y-0.5 text-sm">
              <button
                onClick={() => {
                  closeDrawer();
                  setShowProfileModal(true);
                }}
                className="w-full px-4 py-3 text-left text-[#f8fafc] hover:bg-[#17223b] flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <Key className="w-5 h-5 text-[#0066ff]" />
                <span>Мой профиль</span>
              </button>

              <div className="my-2 border-t border-[#1e293b]" />

              <button
                onClick={logout}
                className="w-full px-4 py-3 text-left text-rose-400 hover:bg-[#17223b] flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-5 h-5 text-rose-400" />
                <span>Выйти из аккаунта</span>
              </button>
            </div>

            <div className="p-3 border-t border-[#1e293b] bg-[#0b101b] text-[12px] text-[#94a3b8] flex items-center gap-2.5">
              <img src={logoUrl} alt="Messenger" className="w-7 h-7 rounded-full object-cover shrink-0 select-none" />
              <div className="flex flex-col gap-0.5">
                <span className="text-[#f8fafc] font-medium leading-none">messenger</span>
                <span className="text-[11px] leading-none">Версия 1.0.0</span>
              </div>
            </div>
          </div>
        </div>
      )}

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
