import React, { useRef, useEffect, useLayoutEffect, useState } from 'react';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { User } from '../types';
import { MessageBubble } from './chat/MessageBubble';
import { MessageInput } from './chat/MessageInput';
import {
  getInitials,
  getAvatarColors,
  formatDateDivider,
  getMessageDateKey,
  formatMembersCount,
} from '../utils/formatters';
import {
  ArrowLeft,
  Users,
  Search,
  MoreVertical,
  Settings,
  X,
  UserPlus,
  Check,
  Bell,
  BellOff,
} from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { createLogger } from '../utils/logger';

const log = createLogger('Chat');
const LOGO_URL = '/logo.png';

interface ChatWindowProps {
  onBack?: () => void;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({ onBack }) => {
  const { user } = useAuth();
  const {
    activeChat,
    messages,
    sendMessage,
    retryMessage,
    loadOlderMessages,
    hasMoreMessages,
    isLoadingOlderMessages,
    isLoadingMessages,
    addChatMembers,
    isChatMuted,
    toggleChatNotifications,
  } = useChat();

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const prevFirstMsgIdRef = useRef<string | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const prevChatIdRef = useRef<string | null>(null);
  const prevScrollHeightRef = useRef<number>(0);

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const isMuted = activeChat ? isChatMuted(activeChat.id) : false;
  const notificationsEnabled = !isMuted;
  const [showMenuDropdown, setShowMenuDropdown] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [isSearchingInChat, setIsSearchingInChat] = useState(false);

  const [showAddMembersModal, setShowAddMembersModal] = useState(false);
  const [addMembersSearchQuery, setAddMembersSearchQuery] = useState('');
  const [availableAddUsers, setAvailableAddUsers] = useState<User[]>([]);
  const [selectedAddUsers, setSelectedAddUsers] = useState<User[]>([]);
  const [isLoadingAddUsers, setIsLoadingAddUsers] = useState(false);
  const [isSubmittingAddMembers, setIsSubmittingAddMembers] = useState(false);
  const addSearchTimerRef = useRef<number | null>(null);
  const addSearchSeqRef = useRef<number>(0);

  const scrollToBottom = (smooth: boolean = false) => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
  };

  useLayoutEffect(() => {
    const el = messagesContainerRef.current;
    const chatId = activeChat?.id || null;
    const firstId = messages[0]?.id || null;
    const lastId = messages[messages.length - 1]?.id || null;

    if (chatId !== prevChatIdRef.current) {
      prevChatIdRef.current = chatId;
      prevFirstMsgIdRef.current = firstId;
      prevLastMsgIdRef.current = lastId;
      scrollToBottom(false);
      return;
    }

    const prepended =
      firstId !== null &&
      firstId !== prevFirstMsgIdRef.current &&
      lastId === prevLastMsgIdRef.current;

    if (prepended && el && prevScrollHeightRef.current > 0) {
      const diff = el.scrollHeight - prevScrollHeightRef.current;
      if (diff > 0) {
        el.scrollTop += diff;
      }
      prevScrollHeightRef.current = 0;
    } else if (lastId !== prevLastMsgIdRef.current) {
      scrollToBottom(false);
    }

    prevFirstMsgIdRef.current = firstId;
    prevLastMsgIdRef.current = lastId;
  }, [activeChat?.id, messages]);

  useEffect(() => {
    setShowMenuDropdown(false);
    setIsSearchingInChat(false);
    setMessageSearch('');
  }, [activeChat?.id]);

  useEffect(() => {
    return () => {
      if (addSearchTimerRef.current) {
        clearTimeout(addSearchTimerRef.current);
      }
    };
  }, []);

  const handleLoadOlder = async () => {
    const el = messagesContainerRef.current;
    if (el) {
      prevScrollHeightRef.current = el.scrollHeight;
    }
    await loadOlderMessages();
  };

  const loadAvailableUsers = (query: string = '') => {
    if (addSearchTimerRef.current) {
      clearTimeout(addSearchTimerRef.current);
    }

    const trimmed = query.trim();
    const currentSeq = ++addSearchSeqRef.current;

    if (!trimmed) {
      setAvailableAddUsers([]);
      setIsLoadingAddUsers(false);
      return;
    }

    setIsLoadingAddUsers(true);
    addSearchTimerRef.current = window.setTimeout(async () => {
      try {
        const users = await api.searchUsers(trimmed);
        if (currentSeq !== addSearchSeqRef.current) return;
        const existingMemberIds = new Set((activeChat?.members || []).map((m) => m.id));
        setAvailableAddUsers(users.filter((u) => !existingMemberIds.has(u.id)));
      } catch (err) {
        if (currentSeq !== addSearchSeqRef.current) return;
        log.error('Failed to search users:', err);
        setAvailableAddUsers([]);
      } finally {
        if (currentSeq === addSearchSeqRef.current) {
          setIsLoadingAddUsers(false);
        }
      }
    }, 200);
  };

  const handleOpenAddMembers = () => {
    setShowMenuDropdown(false);
    setShowSettingsModal(false);
    setSelectedAddUsers([]);
    setAddMembersSearchQuery('');
    setAvailableAddUsers([]);
    addSearchSeqRef.current += 1;
    setShowAddMembersModal(true);
  };

  const toggleAddUserSelection = (u: User) => {
    setSelectedAddUsers((prev) => {
      const exists = prev.some((item) => item.id === u.id);
      return exists ? prev.filter((item) => item.id !== u.id) : [...prev, u];
    });
  };

  const handleConfirmAddMembers = async () => {
    if (!activeChat || selectedAddUsers.length === 0) return;
    setIsSubmittingAddMembers(true);
    try {
      await addChatMembers(
        activeChat.id,
        selectedAddUsers.map((u) => u.id)
      );
      setShowAddMembersModal(false);
      setSelectedAddUsers([]);
      setAddMembersSearchQuery('');
    } catch (err) {
      log.error('Failed to add members:', err);
    } finally {
      setIsSubmittingAddMembers(false);
    }
  };

  if (!activeChat) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center messenger-wallpaper select-none">
        <div className="w-24 h-24 rounded-full overflow-hidden mb-4 select-none">
          <img src={LOGO_URL} alt="Messenger" className="w-full h-full object-cover" />
        </div>
        <h3 className="text-xl font-medium text-[#f8fafc] mb-2">Выберите чат</h3>
        <p className="text-sm text-[#94a3b8] max-w-xs leading-relaxed">
          Выберите контакт из списка слева, чтобы начать переписку.
        </p>
      </div>
    );
  }

  const members = activeChat.members || [];
  const otherMember = members.find((m) => m.id !== user?.id) || members[0];
  const displayName = activeChat.isGroup
    ? activeChat.name || 'Групповой чат'
    : otherMember?.username || activeChat.name || 'Чат';
  const avatarColors = getAvatarColors(displayName);

  const displayedMessages = messageSearch.trim()
    ? messages.filter((m) =>
        m.content.toLowerCase().includes(messageSearch.toLowerCase().trim())
      )
    : messages;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#0b0f19] overflow-hidden select-none">
      <div className="h-14 sm:h-16 px-3 sm:px-4 bg-[#0f172a] border-b border-[#1e293b] flex items-center justify-between z-20 shrink-0 sticky top-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {onBack && (
            <button
              onClick={onBack}
              className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center -ml-1 text-[#94a3b8] hover:text-white rounded-full hover:bg-[#1e293b] transition-colors cursor-pointer"
              aria-label="Назад к списку чатов"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          <div
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center gap-2.5 sm:gap-3 min-w-0 cursor-pointer group"
            title="Настройки чата"
          >
            <div className="relative shrink-0">
              <div
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white font-semibold text-xs sm:text-sm shadow-sm group-hover:opacity-90 transition-opacity`}
              >
                {activeChat.isGroup ? <Users className="w-4 h-4 sm:w-5 sm:h-5" /> : getInitials(displayName)}
              </div>
            </div>

            <div className="min-w-0">
              <h3 className="text-[14px] sm:text-[15px] font-medium text-[#f8fafc] group-hover:text-white truncate leading-tight flex items-center gap-1.5">
                <span>{displayName}</span>
                {isMuted && (
                  <span title="Уведомления отключены" className="inline-flex">
                    <BellOff className="w-3.5 h-3.5 text-[#94a3b8] shrink-0" />
                  </span>
                )}
              </h3>
              <p className="text-[11px] sm:text-[12px] truncate leading-tight">
                {activeChat.isGroup ? (
                  <span className="text-[#94a3b8]">{formatMembersCount(members.length)}</span>
                ) : (
                  <span className="text-[#94a3b8]">@{otherMember?.username || 'user'}</span>
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 relative">
          <button
            type="button"
            onClick={() => setIsSearchingInChat(!isSearchingInChat)}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isSearchingInChat
                ? 'text-[#0066ff] bg-[#1e293b]'
                : 'text-[#94a3b8] hover:text-[#f8fafc] hover:bg-[#1e293b]'
            }`}
            title="Поиск по сообщениям"
            aria-label="Поиск по сообщениям"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenuDropdown(!showMenuDropdown);
            }}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer relative z-50 ${
              showMenuDropdown
                ? 'text-[#0066ff] bg-[#1e293b]'
                : 'text-[#94a3b8] hover:text-[#f8fafc] hover:bg-[#1e293b]'
            }`}
            title="Настройки чата"
            aria-label="Опции чата"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {showMenuDropdown && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenuDropdown(false);
                }}
              />
              <div className="absolute right-0 top-full mt-1.5 w-56 bg-[#17223b] border border-[#1e293b] rounded-xl shadow-2xl p-1 z-50 animate-pop-in">
                {activeChat.isGroup && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenAddMembers();
                    }}
                    className="w-full px-4 py-3 rounded-lg text-left text-sm font-medium text-[#f8fafc] hover:bg-[#0f172a] active:bg-[#0b101b] flex items-center gap-3 transition-colors cursor-pointer select-none"
                  >
                    <UserPlus className="w-4 h-4 text-[#0066ff] shrink-0" />
                    <span>Добавить участников</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (activeChat) toggleChatNotifications(activeChat.id);
                    setShowMenuDropdown(false);
                  }}
                  className="w-full px-4 py-3 rounded-lg text-left text-sm font-medium text-[#f8fafc] hover:bg-[#0f172a] active:bg-[#0b101b] flex items-center gap-3 transition-colors cursor-pointer select-none"
                >
                  {isMuted ? (
                    <>
                      <Bell className="w-4 h-4 text-[#10b981] shrink-0" />
                      <span>Включить звук</span>
                    </>
                  ) : (
                    <>
                      <BellOff className="w-4 h-4 text-[#94a3b8] shrink-0" />
                      <span>Отключить звук</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSettingsModal(true);
                    setShowMenuDropdown(false);
                  }}
                  className="w-full px-4 py-3 rounded-lg text-left text-sm font-medium text-[#f8fafc] hover:bg-[#0f172a] active:bg-[#0b101b] flex items-center gap-3 transition-colors cursor-pointer select-none"
                >
                  <Settings className="w-4 h-4 text-[#0066ff] shrink-0" />
                  <span>Настройки чата</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {isSearchingInChat && (
        <div className="px-4 py-2 bg-[#0f172a] border-b border-[#1e293b] flex items-center gap-2">
          <Search className="w-4 h-4 text-[#94a3b8]" />
          <input
            type="text"
            placeholder="Поиск по диалогу..."
            value={messageSearch}
            onChange={(e) => setMessageSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm text-[#f8fafc] placeholder-[#64748b] focus:outline-none"
            autoFocus
          />
          {messageSearch && (
            <span className="text-xs text-[#94a3b8]">
              Найдено: {displayedMessages.length}
            </span>
          )}
          <button
            onClick={() => {
              setIsSearchingInChat(false);
              setMessageSearch('');
            }}
            className="p-1 text-[#94a3b8] hover:text-white rounded-full cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div ref={messagesContainerRef} className="flex-1 overflow-y-auto messenger-wallpaper px-2 sm:px-4 py-3 flex flex-col">
        <div className="max-w-4xl mx-auto w-full flex-1 flex flex-col min-h-0">
          {hasMoreMessages && !messageSearch.trim() && !isLoadingMessages && (
            <div className="flex justify-center my-2">
              <button
                type="button"
                onClick={handleLoadOlder}
                disabled={isLoadingOlderMessages}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-[#17223b] hover:bg-[#1e293b] text-[#94a3b8] hover:text-[#f8fafc] border border-[#1e293b] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isLoadingOlderMessages ? 'Загрузка...' : 'Загрузить ранние сообщения'}
              </button>
            </div>
          )}

          <div className="flex-1 flex flex-col min-h-0 mt-auto">
            {isLoadingMessages ? (
              <div className="text-center py-8 text-[#708499] text-sm">
                Загрузка сообщений...
              </div>
            ) : displayedMessages.length > 0 ? (
              displayedMessages.map((msg, idx) => {
                const prevDateKey = idx > 0 ? getMessageDateKey(displayedMessages[idx - 1].createdAt) : null;
                const currDateKey = getMessageDateKey(msg.createdAt);
                const showDateDivider = idx === 0 || currDateKey !== prevDateKey;
                const dateLabel = formatDateDivider(msg.createdAt);

                const effectiveUsername =
                  msg.senderUsername || activeChat.members?.find((m) => m.id === msg.senderId)?.username;
                const isOutgoing =
                  msg.isOutgoing ??
                  (msg.senderId === user?.id || (!!effectiveUsername && effectiveUsername === user?.username));

                return (
                  <React.Fragment key={msg.id}>
                    {showDateDivider && dateLabel && (
                      <div className="flex justify-center my-2.5 select-none pointer-events-none">
                        <span className="tg-date-badge text-[12px] font-medium px-3 py-1 rounded-full shadow-sm">
                          {dateLabel}
                        </span>
                      </div>
                    )}
                    <MessageBubble
                      message={msg.senderUsername ? msg : { ...msg, senderUsername: effectiveUsername }}
                      isOutgoing={isOutgoing}
                      showSenderHeader={activeChat.isGroup}
                      onRetry={retryMessage}
                    />
                  </React.Fragment>
                );
              })
            ) : (
              <div className="text-center py-12 text-[#708499] text-sm">
                {messageSearch.trim() ? 'Совпадений не найдено.' : 'Сообщений пока нет. Начните беседу!'}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>
      </div>

      <MessageInput
        onSendMessage={sendMessage}
        disabled={false}
      />

      {showSettingsModal && (
        <Modal
          isOpen={showSettingsModal}
          onClose={() => setShowSettingsModal(false)}
          title="Настройки чата"
          subtitle={displayName}
          footer={
            <Button variant="primary" onClick={() => setShowSettingsModal(false)}>
              Готово
            </Button>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 bg-[#17223b] rounded-xl border border-[#1e293b] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-[#f8fafc]">Уведомления</p>
                  <p className="text-[11px] text-[#94a3b8]">Звук и всплывающие оповещения</p>
                </div>
                <button
                  type="button"
                  onClick={() => activeChat && toggleChatNotifications(activeChat.id)}
                  className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    notificationsEnabled ? 'bg-[#0066ff]' : 'bg-[#0f172a]'
                  }`}
                  title={notificationsEnabled ? 'Отключить звук' : 'Включить звук'}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {activeChat.isGroup && (
              <div className="p-3.5 bg-[#17223b] rounded-xl border border-[#1e293b] space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-[#f8fafc]">Участники группы</p>
                  <span className="text-[11px] text-[#94a3b8]">
                    {formatMembersCount(members.length)}
                  </span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {members.map((m) => {
                    const isMe = m.id === user?.id;
                    const colors = getAvatarColors(m.username);
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-[#0f172a]/60 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white text-[11px] font-semibold shrink-0 shadow-xs`}
                          >
                            {getInitials(m.username)}
                          </div>
                          <span className="text-sm text-[#f8fafc] font-medium truncate">@{m.username}</span>
                        </div>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#0066ff]/20 text-[#0066ff] font-medium shrink-0">
                            вы
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {showAddMembersModal && (
        <Modal
          isOpen={showAddMembersModal}
          onClose={() => {
            if (!isSubmittingAddMembers) {
              setShowAddMembersModal(false);
              setSelectedAddUsers([]);
            }
          }}
          title="Добавить участников"
          subtitle={`Группа «${displayName}»`}
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowAddMembersModal(false);
                  setSelectedAddUsers([]);
                }}
                disabled={isSubmittingAddMembers}
              >
                Отмена
              </Button>
              <Button
                variant="primary"
                onClick={handleConfirmAddMembers}
                disabled={selectedAddUsers.length === 0 || isSubmittingAddMembers}
              >
                {isSubmittingAddMembers
                  ? 'Добавление...'
                  : selectedAddUsers.length > 0
                  ? `Добавить (${selectedAddUsers.length})`
                  : 'Добавить'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {selectedAddUsers.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#94a3b8]">
                    Выбрано пользователей: {selectedAddUsers.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto py-0.5">
                  {selectedAddUsers.map((u) => (
                    <span
                      key={u.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0066ff]/20 text-[#0066ff] border border-[#0066ff]/30 text-xs font-medium"
                    >
                      <span>@{u.username}</span>
                      <button
                        type="button"
                        onClick={() => toggleAddUserSelection(u)}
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
                Поиск пользователей:
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-3 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Введите логин пользователя..."
                  value={addMembersSearchQuery}
                  onChange={(e) => {
                    setAddMembersSearchQuery(e.target.value);
                    loadAvailableUsers(e.target.value);
                  }}
                  autoFocus
                  className="w-full pl-9 pr-3 py-2 bg-[#17223b] border border-[#1e293b] rounded-xl text-[16px] sm:text-sm text-white placeholder-[#64748b] focus:outline-none focus:border-[#0066ff]"
                />
              </div>
            </div>

            {addMembersSearchQuery.trim() && (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {isLoadingAddUsers ? (
                  <div className="text-center py-6 text-xs text-[#94a3b8]">Поиск пользователей...</div>
                ) : availableAddUsers.length > 0 ? (
                  availableAddUsers.map((u) => {
                    const isChecked = selectedAddUsers.some((sel) => sel.id === u.id);
                    const colors = getAvatarColors(u.username);
                    return (
                      <div
                        key={u.id}
                        onClick={() => toggleAddUserSelection(u)}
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
