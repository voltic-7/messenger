import React, { useState, useRef, useEffect } from 'react';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { ChatListItem } from './chat/ChatListItem';
import {
  Search,
  UserPlus,
  Users,
  Menu,
  X,
  Edit3,
  MessageSquare,
  Check,
} from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { User } from '../types';
import { api } from '../services/api';
import { getInitials, getAvatarColors } from '../utils/formatters';
import { createLogger } from '../utils/logger';

const log = createLogger('Chat');

interface ChatListProps {
  onChatSelected?: () => void;
  onOpenDrawer?: () => void;
}

export const ChatList: React.FC<ChatListProps> = ({ onChatSelected, onOpenDrawer }) => {
  const { user } = useAuth();
  const {
    filteredChats,
    activeChatId,
    selectChat,
    searchQuery,
    setSearchQuery,
    createDirectChat,
    createGroupChat,
    isLoadingChats,
  } = useChat();

  const [showFabMenu, setShowFabMenu] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);

  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [foundUsers, setFoundUsers] = useState<User[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);

  const [groupName, setGroupName] = useState('');
  const [groupUserSearchQuery, setGroupUserSearchQuery] = useState('');
  const [availableGroupUsers, setAvailableGroupUsers] = useState<User[]>([]);
  const [isLoadingGroupUsers, setIsLoadingGroupUsers] = useState(false);
  const [selectedGroupUsers, setSelectedGroupUsers] = useState<User[]>([]);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  const directSearchTimerRef = useRef<number | null>(null);
  const directSearchSeqRef = useRef<number>(0);
  const groupSearchTimerRef = useRef<number | null>(null);
  const groupSearchSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (directSearchTimerRef.current) clearTimeout(directSearchTimerRef.current);
      if (groupSearchTimerRef.current) clearTimeout(groupSearchTimerRef.current);
    };
  }, []);

  const handleUserSearch = (query: string) => {
    setUserSearchQuery(query);
    if (directSearchTimerRef.current) {
      clearTimeout(directSearchTimerRef.current);
    }
    const seq = ++directSearchSeqRef.current;

    if (!query.trim()) {
      setFoundUsers([]);
      setIsSearchingUsers(false);
      return;
    }

    setIsSearchingUsers(true);
    directSearchTimerRef.current = window.setTimeout(async () => {
      try {
        const users = await api.searchUsers(query);
        if (seq !== directSearchSeqRef.current) return;
        setFoundUsers(users.filter((u) => u.id !== user?.id));
      } catch (err) {
        if (seq !== directSearchSeqRef.current) return;
        log.error('Failed to search users:', err);
      } finally {
        if (seq === directSearchSeqRef.current) {
          setIsSearchingUsers(false);
        }
      }
    }, 200);
  };

  const handleStartDirectChat = async (targetUser: User) => {
    try {
      await createDirectChat(targetUser);
      setShowNewChatModal(false);
      setUserSearchQuery('');
      setFoundUsers([]);
      onChatSelected?.();
    } catch (err) {
      log.error('Failed to create chat:', err);
    }
  };

  const loadGroupUsers = (query: string = '') => {
    if (groupSearchTimerRef.current) {
      clearTimeout(groupSearchTimerRef.current);
    }
    const seq = ++groupSearchSeqRef.current;
    const trimmed = query.trim();

    if (!trimmed) {
      setAvailableGroupUsers([]);
      setIsLoadingGroupUsers(false);
      return;
    }

    setIsLoadingGroupUsers(true);
    groupSearchTimerRef.current = window.setTimeout(async () => {
      try {
        const users = await api.searchUsers(trimmed);
        if (seq !== groupSearchSeqRef.current) return;
        setAvailableGroupUsers(users.filter((u) => u.id !== user?.id));
      } catch (err) {
        if (seq !== groupSearchSeqRef.current) return;
        log.error('Failed to search users for group:', err);
        setAvailableGroupUsers([]);
      } finally {
        if (seq === groupSearchSeqRef.current) {
          setIsLoadingGroupUsers(false);
        }
      }
    }, 200);
  };

  const handleOpenNewGroupModal = () => {
    setShowFabMenu(false);
    setShowNewGroupModal(true);
    setGroupName('');
    setGroupUserSearchQuery('');
    setSelectedGroupUsers([]);
    setAvailableGroupUsers([]);
    groupSearchSeqRef.current += 1;
  };

  const toggleGroupUserSelection = (targetUser: User) => {
    setSelectedGroupUsers((prev) => {
      const exists = prev.some((u) => u.id === targetUser.id);
      return exists ? prev.filter((u) => u.id !== targetUser.id) : [...prev, targetUser];
    });
  };

  const handleCreateGroup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!groupName.trim() || isCreatingGroup) return;
    setIsCreatingGroup(true);
    try {
      await createGroupChat(groupName.trim(), selectedGroupUsers.map((u) => u.id));
      setShowNewGroupModal(false);
      setGroupName('');
      setSelectedGroupUsers([]);
      setGroupUserSearchQuery('');
      onChatSelected?.();
    } catch (err) {
      log.error('Failed to create group:', err);
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const displayedChats = filteredChats;

  return (
    <div className="flex flex-col h-full bg-[#0f172a] relative select-none">
      <div className="p-2.5 pb-1 pt-[max(0.625rem,env(safe-area-inset-top,0px))] flex items-center gap-2">
        <button
          onClick={onOpenDrawer}
          className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#94a3b8] hover:text-[#f8fafc] hover:bg-[#1e293b] rounded-full transition-colors cursor-pointer shrink-0"
          title="Меню"
          aria-label="Меню профиля"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex-1 relative flex items-center">
          <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 pointer-events-none" />
          <input
            type="text"
            placeholder="Поиск"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-9 pr-9 bg-[#17223b] text-[16px] sm:text-[14px] text-[#f8fafc] placeholder-[#64748b] rounded-full focus:outline-none focus:bg-[#0b101b] focus:ring-1 focus:ring-[#0066ff] border border-[#1e293b] transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 p-1.5 text-[#94a3b8] hover:text-white rounded-full cursor-pointer"
              aria-label="Очистить поиск"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1 space-y-0.5 pb-24">
        {isLoadingChats && displayedChats.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-[#94a3b8] text-xs">
            <div className="animate-spin w-6 h-6 border-2 border-[#0066ff] border-t-transparent rounded-full mb-2" />
            <span>Загрузка чатов...</span>
          </div>
        ) : displayedChats.length > 0 ? (
          displayedChats.map((chat) => (
            <ChatListItem
              key={chat.id}
              chat={chat}
              isActive={chat.id === activeChatId}
              currentUserId={user?.id}
              onClick={() => {
                selectChat(chat.id);
                onChatSelected?.();
              }}
            />
          ))
        ) : (
          <div className="flex flex-col items-center justify-center h-48 p-4 text-center text-[#94a3b8]">
            <MessageSquare className="w-8 h-8 mb-2 opacity-40" />
            <p className="text-sm font-medium text-[#f8fafc]">Чатов пока нет</p>
            <p className="text-xs text-[#94a3b8] mt-1">
              Нажмите синюю кнопку с карандашом, чтобы начать общение.
            </p>
          </div>
        )}
      </div>

      {showFabMenu && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setShowFabMenu(false)}
        />
      )}

      <div className="absolute bottom-6 right-5 z-20">
        {showFabMenu && (
          <div className="absolute bottom-16 right-0 w-52 bg-[#17223b] border border-[#1e293b] rounded-2xl shadow-2xl py-1.5 mb-1 z-30 animate-pop-in">
            <button
              onClick={() => {
                setShowFabMenu(false);
                setShowNewChatModal(true);
                handleUserSearch('');
              }}
              className="w-full px-4 py-3 text-left text-sm font-medium text-[#f8fafc] hover:bg-[#0f172a] active:bg-[#0b101b] flex items-center gap-3 transition-colors cursor-pointer select-none"
            >
              <UserPlus className="w-4 h-4 text-[#0066ff] shrink-0" />
              <span>Новый диалог</span>
            </button>
            <button
              onClick={handleOpenNewGroupModal}
              className="w-full px-4 py-3 text-left text-sm font-medium text-[#f8fafc] hover:bg-[#0f172a] active:bg-[#0b101b] flex items-center gap-3 transition-colors cursor-pointer select-none"
            >
              <Users className="w-4 h-4 text-[#10b981] shrink-0" />
              <span>Создать группу</span>
            </button>
          </div>
        )}

        <button
          onClick={() => setShowFabMenu(!showFabMenu)}
          className="w-13 h-13 rounded-full tg-fab text-white flex items-center justify-center shadow-lg cursor-pointer"
          title="Написать сообщение"
          aria-label="Написать сообщение"
        >
          {showFabMenu ? <X className="w-6 h-6" /> : <Edit3 className="w-5 h-5 ml-0.5" />}
        </button>
      </div>

      {showNewChatModal && (
        <Modal
          isOpen={showNewChatModal}
          onClose={() => setShowNewChatModal(false)}
          title="Новый диалог"
          subtitle="Выберите контакт для начала переписки"
        >
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Поиск по имени пользователя..."
                value={userSearchQuery}
                onChange={(e) => handleUserSearch(e.target.value)}
                autoFocus
                className="w-full pl-9 pr-3 py-2 bg-[#17223b] border border-[#1e293b] rounded-xl text-[16px] sm:text-sm text-[#f8fafc] placeholder-[#64748b] focus:outline-none focus:border-[#0066ff]"
              />
            </div>

            <div className="space-y-1 max-h-60 overflow-y-auto">
              {isSearchingUsers ? (
                <div className="text-center py-4 text-xs text-[#94a3b8]">Поиск пользователей...</div>
              ) : foundUsers.length > 0 ? (
                foundUsers.map((u) => {
                  const colors = getAvatarColors(u.username);
                  return (
                    <button
                      key={u.id}
                      onClick={() => handleStartDirectChat(u)}
                      className="w-full p-2.5 rounded-xl hover:bg-[#1e293b] flex items-center justify-between transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-xs font-semibold text-white`}
                        >
                          {getInitials(u.username)}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-[#f8fafc]">@{u.username}</p>
                        </div>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="text-center py-6 text-xs text-[#94a3b8]">
                  {userSearchQuery ? 'Пользователь не найден' : 'Введите логин пользователя для начала диалога'}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {showNewGroupModal && (
        <Modal
          isOpen={showNewGroupModal}
          onClose={() => setShowNewGroupModal(false)}
          title="Создать группу"
          subtitle="Новый групповой чат"
          footer={
            <>
              <Button variant="ghost" onClick={() => setShowNewGroupModal(false)}>
                Отмена
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateGroup}
                disabled={!groupName.trim() || isCreatingGroup}
              >
                {isCreatingGroup ? 'Создание...' : 'Создать'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-[#94a3b8] block mb-1">
                Название группы
              </label>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCreateGroup();
                  }
                }}
                autoFocus
                className="w-full px-3 py-2 bg-[#17223b] border border-[#1e293b] rounded-xl text-[16px] sm:text-sm text-[#f8fafc] placeholder-[#64748b] focus:outline-none focus:border-[#0066ff]"
              />
            </div>

            {selectedGroupUsers.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#94a3b8]">
                    Выбрано участников: {selectedGroupUsers.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto py-0.5">
                  {selectedGroupUsers.map((u) => (
                    <span
                      key={u.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0066ff]/20 text-[#0066ff] border border-[#0066ff]/30 text-xs font-medium"
                    >
                      <span>@{u.username}</span>
                      <button
                        type="button"
                        onClick={() => toggleGroupUserSelection(u)}
                        className="hover:text-red-300 transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94a3b8] block">
                Добавить участников:
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-3 pointer-events-none" />
                <input
                  type="text"
                  value={groupUserSearchQuery}
                  onChange={(e) => {
                    setGroupUserSearchQuery(e.target.value);
                    loadGroupUsers(e.target.value);
                  }}
                  className="w-full pl-9 pr-3 py-2 bg-[#17223b] border border-[#1e293b] rounded-xl text-[16px] sm:text-sm text-[#f8fafc] placeholder-[#64748b] focus:outline-none focus:border-[#0066ff]"
                />
              </div>
            </div>

            {groupUserSearchQuery.trim() && (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {isLoadingGroupUsers ? (
                  <div className="text-center py-6 text-xs text-[#94a3b8]">Поиск пользователей...</div>
                ) : availableGroupUsers.length > 0 ? (
                  availableGroupUsers.map((u) => {
                    const isChecked = selectedGroupUsers.some((sel) => sel.id === u.id);
                    const colors = getAvatarColors(u.username);
                    return (
                      <div
                        key={u.id}
                        onClick={() => toggleGroupUserSelection(u)}
                        className={`flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-all border ${
                          isChecked
                            ? 'bg-[#1e293b] border-[#0066ff]/40'
                            : 'hover:bg-[#1e293b]/60 border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white text-[12px] font-semibold shrink-0 shadow-xs`}
                          >
                            {getInitials(u.username)}
                          </div>
                          <p className="text-sm text-[#f8fafc] font-medium truncate">@{u.username}</p>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-md flex items-center justify-center transition-all shrink-0 ${
                            isChecked
                              ? 'bg-[#0066ff] text-white shadow-sm ring-2 ring-[#0066ff]/30'
                              : 'border border-[#334155] bg-[#0f172a]'
                          }`}
                        >
                          {isChecked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-6 text-xs text-[#94a3b8]">
                    Пользователи не найдены
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
