import React, { useRef, useEffect, useState } from 'react';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { MessageBubble } from './chat/MessageBubble';
import { MessageInput } from './chat/MessageInput';
import { getInitials, getAvatarColors, formatDateDivider } from '../utils/formatters';
import {
  ArrowLeft,
  Users,
  Search,
  MoreVertical,
  Settings,
  X,
  Send,
  Bookmark,
} from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';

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
    isLoadingMessages,
  } = useChat();

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [showMenuDropdown, setShowMenuDropdown] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [isSearchingInChat, setIsSearchingInChat] = useState(false);

  // Auto-scroll on new message
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Close dropdown menu when switching chats
  useEffect(() => {
    setShowMenuDropdown(false);
  }, [activeChat?.id]);

  if (!activeChat) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center telegram-wallpaper select-none">
        <div className="w-24 h-24 rounded-full bg-[#17212b] border border-[#242f3d] flex items-center justify-center text-[#3390ec] mb-4 shadow-xl">
          <Send className="w-10 h-10 ml-1 opacity-90 -rotate-12" />
        </div>
        <h3 className="text-xl font-medium text-[#f5f5f5] mb-2">Выберите чат</h3>
        <p className="text-sm text-[#708499] max-w-xs leading-relaxed">
          Выберите контакт из списка слева, чтобы начать переписку.
        </p>
      </div>
    );
  }

  // Chat display details
  const isSavedMessages = activeChat.isSavedMessages || activeChat.id === 'saved-messages';
  const members = activeChat.members || [];
  const otherMember = members.find((m) => m.id !== user?.id) || members[0];
  const displayName = isSavedMessages
    ? 'Избранное'
    : activeChat.isGroup
    ? activeChat.name || 'Групповой чат'
    : otherMember?.username || activeChat.name || 'Чат';
  const avatarColors = getAvatarColors(displayName);

  // Filter messages in chat if searching
  const displayedMessages = messageSearch.trim()
    ? messages.filter((m) =>
        m.content.toLowerCase().includes(messageSearch.toLowerCase().trim())
      )
    : messages;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#0e1621] overflow-hidden select-none">
      {/* Telegram Chat Header */}
      <div className="h-14 px-4 bg-[#17212b] border-b border-[#101921] flex items-center justify-between z-20 shrink-0 relative">
        <div className="flex items-center gap-3 min-w-0">
          {/* Mobile Back Button */}
          {onBack && (
            <button
              onClick={onBack}
              className="md:hidden p-1.5 -ml-1 text-[#708499] hover:text-white rounded-full hover:bg-[#202b36] transition-colors cursor-pointer"
              aria-label="Назад к списку чатов"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          {/* Chat Info (Clickable to open chat settings) */}
          <div
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center gap-3 min-w-0 cursor-pointer group"
            title="Настройки чата"
          >
            {/* Round Avatar */}
            <div className="relative shrink-0">
              {isSavedMessages ? (
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#3390ec] to-[#2470be] flex items-center justify-center text-white shadow-md">
                  <Bookmark className="w-5 h-5 fill-white/25 stroke-[2.2]" />
                </div>
              ) : (
                <div
                  className={`w-10 h-10 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white font-semibold text-sm shadow-sm group-hover:opacity-90 transition-opacity`}
                >
                  {activeChat.isGroup ? <Users className="w-5 h-5" /> : getInitials(displayName)}
                </div>
              )}
            </div>

            {/* Chat Title & Subtitle */}
            <div className="min-w-0">
              <h3 className="text-[15px] font-medium text-[#f5f5f5] group-hover:text-white truncate leading-tight flex items-center gap-1.5">
                <span>{displayName}</span>
              </h3>
              <p className="text-[12px] truncate leading-tight">
                {isSavedMessages ? (
                  <span className="text-[#3390ec]">сохранённые сообщения</span>
                ) : activeChat.isGroup ? (
                  <span className="text-[#708499]">{(activeChat.members || []).length} участников</span>
                ) : (
                  <span className="text-[#708499]">@{otherMember?.username || 'user'}</span>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 relative">
          <button
            type="button"
            onClick={() => setIsSearchingInChat(!isSearchingInChat)}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isSearchingInChat
                ? 'text-[#3390ec] bg-[#202b36]'
                : 'text-[#708499] hover:text-[#f5f5f5] hover:bg-[#202b36]'
            }`}
            title="Поиск по сообщениям"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenuDropdown(!showMenuDropdown);
            }}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer relative z-50 ${
              showMenuDropdown
                ? 'text-[#3390ec] bg-[#202b36]'
                : 'text-[#708499] hover:text-[#f5f5f5] hover:bg-[#202b36]'
            }`}
            title="Настройки чата"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {/* Settings Dropdown Menu */}
          {showMenuDropdown && (
            <>
              {/* Click-outside backdrop */}
              <div
                className="fixed inset-0 z-40"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenuDropdown(false);
                }}
              />
              <div className="absolute right-0 top-full mt-1.5 w-56 bg-[#242f3d] border border-[#101921] rounded-xl shadow-2xl p-1 z-50 animate-pop-in">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSettingsModal(true);
                    setShowMenuDropdown(false);
                  }}
                  className="w-full px-4 py-3 rounded-lg text-left text-sm font-medium text-[#f5f5f5] hover:bg-[#17212b] active:bg-[#121921] flex items-center gap-3 transition-colors cursor-pointer select-none"
                >
                  <Settings className="w-4 h-4 text-[#3390ec] shrink-0" />
                  <span>Настройки чата</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* In-Chat Search Bar */}
      {isSearchingInChat && (
        <div className="px-4 py-2 bg-[#17212b] border-b border-[#101921] flex items-center gap-2">
          <Search className="w-4 h-4 text-[#708499]" />
          <input
            type="text"
            placeholder="Поиск по диалогу..."
            value={messageSearch}
            onChange={(e) => setMessageSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm text-[#f5f5f5] placeholder-[#708499] focus:outline-none"
            autoFocus
          />
          {messageSearch && (
            <span className="text-xs text-[#708499]">
              Найдено: {displayedMessages.length}
            </span>
          )}
          <button
            onClick={() => {
              setIsSearchingInChat(false);
              setMessageSearch('');
            }}
            className="p-1 text-[#708499] hover:text-white rounded-full cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Chat Messages Body with Telegram Wallpaper */}
      <div className="flex-1 overflow-y-auto telegram-wallpaper px-2 sm:px-4 py-3 flex flex-col">
        {/* Date Divider (Telegram Style) */}
        <div className="flex justify-center my-2 select-none sticky top-1 z-0 pointer-events-none">
          <span className="tg-date-badge text-[12px] font-medium px-3 py-1 rounded-full shadow-sm pointer-events-none">
            {messages.length > 0
              ? formatDateDivider(messages[0].createdAt)
              : 'Сегодня'}
          </span>
        </div>

        {/* Message List */}
        <div className="flex-1 flex flex-col justify-end min-h-0">
          {isLoadingMessages ? (
            <div className="text-center py-8 text-[#708499] text-sm">
              Загрузка сообщений...
            </div>
          ) : displayedMessages.length > 0 ? (
            displayedMessages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isOutgoing={msg.senderId === user?.id}
                showSenderHeader={activeChat.isGroup}
                onRetry={retryMessage}
              />
            ))
          ) : (
            <div className="text-center py-12 text-[#708499] text-sm">
              {isSavedMessages
                ? 'Сохраняйте сюда важные сообщения, заметки и ссылки 📌'
                : 'Сообщений пока нет. Начните беседу!'}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Message Input Area */}
      <MessageInput
        onSendMessage={sendMessage}
        disabled={false}
      />

      {/* Chat Settings Modal */}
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
            <div className="p-3.5 bg-[#242f3d] rounded-xl border border-[#101921] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-[#f5f5f5]">Уведомления</p>
                  <p className="text-[11px] text-[#708499]">Звук и всплывающие оповещения</p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotificationsEnabled(!notificationsEnabled)}
                  className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    notificationsEnabled ? 'bg-[#3390ec]' : 'bg-[#17212b]'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Group Members List */}
            {activeChat.isGroup && (
              <div className="p-3.5 bg-[#242f3d] rounded-xl border border-[#101921] space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-[#f5f5f5]">Участники группы</p>
                  <span className="text-[11px] text-[#708499]">
                    {members.length} {members.length === 1 ? 'участник' : members.length < 5 ? 'участника' : 'участников'}
                  </span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {members.map((m) => {
                    const isMe = m.id === user?.id;
                    const colors = getAvatarColors(m.username);
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-[#17212b]/60 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full bg-gradient-to-br ${colors.from} ${colors.to} flex items-center justify-center text-white text-[11px] font-semibold shrink-0 shadow-xs`}
                          >
                            {getInitials(m.username)}
                          </div>
                          <span className="text-sm text-[#f5f5f5] font-medium truncate">@{m.username}</span>
                        </div>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#3390ec]/20 text-[#3390ec] font-medium shrink-0">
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
    </div>
  );
};
