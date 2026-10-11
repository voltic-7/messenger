import React, { useState } from 'react';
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
} from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { User } from '../types';
import { api } from '../services/api';
import { getInitials, getAvatarColors } from '../utils/formatters';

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

  const [filterType, setFilterType] = useState<'all' | 'direct' | 'group'>('all');
  const [showFabMenu, setShowFabMenu] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);

  // New Chat state
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [foundUsers, setFoundUsers] = useState<User[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);

  // New Group state
  const [groupName, setGroupName] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);

  // Search users for direct chat
  const handleUserSearch = async (query: string) => {
    setUserSearchQuery(query);
    if (!query.trim()) {
      setFoundUsers([]);
      return;
    }
    setIsSearchingUsers(true);
    try {
      const users = await api.searchUsers(query);
      setFoundUsers(users.filter((u) => u.id !== user?.id));
    } catch (err) {
      console.error('Failed to search users:', err);
    } finally {
      setIsSearchingUsers(false);
    }
  };

  const handleStartDirectChat = async (targetUser: User) => {
    try {
      await createDirectChat(targetUser);
      setShowNewChatModal(false);
      setUserSearchQuery('');
      setFoundUsers([]);
      onChatSelected?.();
    } catch (err) {
      console.error('Failed to create chat:', err);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    try {
      await createGroupChat(groupName.trim(), selectedGroupMembers);
      setShowNewGroupModal(false);
      setGroupName('');
      setSelectedGroupMembers([]);
      onChatSelected?.();
    } catch (err) {
      console.error('Failed to create group:', err);
    }
  };

  // Filter chats by tab
  const displayedChats = filteredChats.filter((chat) => {
    if (filterType === 'direct') return !chat.isGroup;
    if (filterType === 'group') return chat.isGroup;
    return true;
  });

  return (
    <div className="flex flex-col h-full bg-[#17212b] relative select-none">
      {/* Telegram Header: Hamburger + Pill Search */}
      <div className="p-2.5 pb-1 flex items-center gap-2">
        {/* Hamburger Menu Button */}
        <button
          onClick={onOpenDrawer}
          className="p-2 text-[#708499] hover:text-[#f5f5f5] hover:bg-[#202b36] rounded-full transition-colors cursor-pointer shrink-0"
          title="Меню"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Telegram Pill Search Input */}
        <div className="flex-1 relative flex items-center">
          <Search className="w-4 h-4 text-[#708499] absolute left-3 pointer-events-none" />
          <input
            type="text"
            placeholder="Поиск"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 pl-9 pr-8 bg-[#242f3d] text-[14px] text-[#f5f5f5] placeholder-[#708499] rounded-full focus:outline-none focus:bg-[#121921] focus:ring-1 focus:ring-[#3390ec] transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 p-1 text-[#708499] hover:text-white rounded-full cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Telegram Folders / Tabs Bar */}
      <div className="flex border-b border-[#101921] px-2 text-[13px] font-medium shrink-0">
        <button
          onClick={() => setFilterType('all')}
          className={`flex-1 py-2.5 text-center relative transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            filterType === 'all'
              ? 'text-[#3390ec]'
              : 'text-[#708499] hover:text-[#f5f5f5]'
          }`}
        >
          <span>Все чаты</span>
          <span className="text-[11px] px-1.5 py-0.2 bg-[#242f3d] rounded-full text-[#708499]">
            {filteredChats.length}
          </span>
          {filterType === 'all' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3390ec] rounded-t-full" />
          )}
        </button>

        <button
          onClick={() => setFilterType('direct')}
          className={`flex-1 py-2.5 text-center relative transition-colors cursor-pointer ${
            filterType === 'direct'
              ? 'text-[#3390ec]'
              : 'text-[#708499] hover:text-[#f5f5f5]'
          }`}
        >
          <span>Личные</span>
          {filterType === 'direct' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3390ec] rounded-t-full" />
          )}
        </button>

        <button
          onClick={() => setFilterType('group')}
          className={`flex-1 py-2.5 text-center relative transition-colors cursor-pointer ${
            filterType === 'group'
              ? 'text-[#3390ec]'
              : 'text-[#708499] hover:text-[#f5f5f5]'
          }`}
        >
          <span>Группы</span>
          {filterType === 'group' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3390ec] rounded-t-full" />
          )}
        </button>
      </div>

      {/* Chat List Scrollable Area */}
      <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
        {isLoadingChats ? (
          <div className="flex flex-col items-center justify-center h-48 text-[#708499] text-xs">
            <div className="animate-spin w-6 h-6 border-2 border-[#3390ec] border-t-transparent rounded-full mb-2" />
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
          <div className="flex flex-col items-center justify-center h-48 p-4 text-center text-[#708499]">
            <MessageSquare className="w-8 h-8 mb-2 opacity-40" />
            <p className="text-sm font-medium text-[#f5f5f5]">Чатов пока нет</p>
            <p className="text-xs text-[#708499] mt-1">
              Нажмите синюю кнопку с карандашом, чтобы начать общение.
            </p>
          </div>
        )}
      </div>

      {/* Telegram Floating Action Button (FAB) */}
      <div className="absolute bottom-5 right-5 z-20">
        {/* FAB Menu Popover */}
        {showFabMenu && (
          <div className="absolute bottom-16 right-0 w-48 bg-[#242f3d] border border-[#101921] rounded-2xl shadow-2xl py-1.5 mb-1 z-30 animate-pop-in">
            <button
              onClick={() => {
                setShowFabMenu(false);
                setShowNewChatModal(true);
                handleUserSearch('');
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[#f5f5f5] hover:bg-[#17212b] flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#3390ec]" />
              <span>Новый диалог</span>
            </button>
            <button
              onClick={() => {
                setShowFabMenu(false);
                setShowNewGroupModal(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[#f5f5f5] hover:bg-[#17212b] flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#4fae6a]" />
              <span>Создать группу</span>
            </button>
          </div>
        )}

        <button
          onClick={() => setShowFabMenu(!showFabMenu)}
          className="w-13 h-13 rounded-full tg-fab text-white flex items-center justify-center shadow-lg cursor-pointer"
          title="Написать сообщение"
        >
          {showFabMenu ? <X className="w-6 h-6" /> : <Edit3 className="w-5 h-5 ml-0.5" />}
        </button>
      </div>

      {/* New Direct Chat Modal */}
      {showNewChatModal && (
        <Modal
          isOpen={showNewChatModal}
          onClose={() => setShowNewChatModal(false)}
          title="Новый диалог"
          subtitle="Выберите контакт для начала переписки"
        >
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#708499] absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Поиск по имени пользователя..."
                value={userSearchQuery}
                onChange={(e) => handleUserSearch(e.target.value)}
                autoFocus
                className="w-full pl-9 pr-3 py-2 bg-[#242f3d] border border-[#101921] rounded-xl text-sm text-white placeholder-[#708499] focus:outline-none focus:border-[#3390ec]"
              />
            </div>

            <div className="space-y-1 max-h-60 overflow-y-auto">
              {isSearchingUsers ? (
                <div className="text-center py-4 text-xs text-[#708499]">Поиск пользователей...</div>
              ) : foundUsers.length > 0 ? (
                foundUsers.map((u) => {
                  const colors = getAvatarColors(u.username);
                  return (
                    <button
                      key={u.id}
                      onClick={() => handleStartDirectChat(u)}
                      className="w-full p-2.5 rounded-xl hover:bg-[#202b36] flex items-center justify-between transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-xs font-semibold text-white`}
                        >
                          {getInitials(u.username)}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-[#f5f5f5]">@{u.username}</p>
                          <p className="text-[11px] text-[#708499]">
                            {u.isOnline ? 'в сети' : u.lastSeen || 'был(а) недавно'}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="text-center py-6 text-xs text-[#708499]">
                  {userSearchQuery ? 'Пользователь не найден' : 'Введите логин пользователя для начала диалога'}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* New Group Modal */}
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
                disabled={!groupName.trim()}
              >
                Создать
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-[#708499] block mb-1">
                Название группы
              </label>
              <input
                type="text"
                placeholder="Например: C++ Developers"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                autoFocus
                className="w-full px-3 py-2 bg-[#242f3d] border border-[#101921] rounded-xl text-sm text-white placeholder-[#708499] focus:outline-none focus:border-[#3390ec]"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#708499] block mb-2">
                Добавить участников:
              </label>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {['alex_sec', 'elena_crypto', 'dmitry_dev', 'anna_qa'].map((uname) => {
                  const isChecked = selectedGroupMembers.includes(uname);
                  const colors = getAvatarColors(uname);
                  return (
                    <label
                      key={uname}
                      className="flex items-center justify-between p-2 rounded-xl hover:bg-[#202b36] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-7 h-7 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white text-[10px] font-semibold`}
                        >
                          {getInitials(uname)}
                        </div>
                        <span className="text-sm text-[#f5f5f5] font-medium">@{uname}</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          if (isChecked) {
                            setSelectedGroupMembers(selectedGroupMembers.filter((m) => m !== uname));
                          } else {
                            setSelectedGroupMembers([...selectedGroupMembers, uname]);
                          }
                        }}
                        className="rounded border-[#101921] text-[#3390ec] focus:ring-[#3390ec] h-4 w-4"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
