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
  Phone,
  MoreVertical,
  Settings,
  X,
  Send,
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
    sendTyping,
    isLoadingMessages,
    typingUsers,
  } = useChat();

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showMenuDropdown, setShowMenuDropdown] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [isSearchingInChat, setIsSearchingInChat] = useState(false);

  // Auto-scroll on new message
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, typingUsers]);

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
  const otherMember = activeChat.members.find((m) => m.id !== user?.id) || activeChat.members[0];
  const displayName = activeChat.isGroup
    ? activeChat.name || 'Групповой чат'
    : otherMember?.username || 'Чат';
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
      <div className="h-14 px-4 bg-[#17212b] border-b border-[#101921] flex items-center justify-between z-10 shrink-0">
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

          {/* Telegram Round Avatar */}
          <div
            onClick={() => setShowSecurityModal(true)}
            className="relative shrink-0 cursor-pointer"
          >
            <div
              className={`w-10 h-10 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white font-semibold text-sm shadow-sm`}
            >
              {activeChat.isGroup ? <Users className="w-5 h-5" /> : getInitials(displayName)}
            </div>
            {!activeChat.isGroup && otherMember?.isOnline && (
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#4fae6a] rounded-full border-2 border-[#17212b]" />
            )}
          </div>

          {/* Chat Info */}
          <div
            onClick={() => setShowSecurityModal(true)}
            className="min-w-0 cursor-pointer"
          >
            <h3 className="text-[15px] font-medium text-[#f5f5f5] truncate leading-tight flex items-center gap-1.5">
              <span>{displayName}</span>
            </h3>
            <p className="text-[12px] truncate leading-tight">
              {activeChat.isGroup ? (
                <span className="text-[#708499]">{activeChat.members.length} участников</span>
              ) : otherMember?.isOnline ? (
                <span className="text-[#3390ec]">в сети</span>
              ) : (
                <span className="text-[#708499]">{otherMember?.lastSeen || 'был(а) недавно'}</span>
              )}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 relative">
          <button
            onClick={() => alert('Аудио-звонки через C++ сервер будут доступны после реализации')}
            className="p-2 text-[#708499] hover:text-[#f5f5f5] rounded-full hover:bg-[#202b36] transition-colors cursor-pointer"
            title="Позвонить"
          >
            <Phone className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsSearchingInChat(!isSearchingInChat)}
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              isSearchingInChat
                ? 'text-[#3390ec] bg-[#202b36]'
                : 'text-[#708499] hover:text-[#f5f5f5] hover:bg-[#202b36]'
            }`}
            title="Поиск по сообщениям"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowMenuDropdown(!showMenuDropdown)}
            className="p-2 text-[#708499] hover:text-[#f5f5f5] rounded-full hover:bg-[#202b36] transition-colors cursor-pointer"
            title="Дополнительно"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {/* Telegram Dropdown Menu */}
          {showMenuDropdown && (
            <div className="absolute right-0 top-11 w-52 bg-[#242f3d] border border-[#101921] rounded-xl shadow-2xl py-1.5 z-40 animate-pop-in">
              <button
                onClick={() => {
                  setShowSecurityModal(true);
                  setShowMenuDropdown(false);
                }}
                className="w-full px-3.5 py-2 text-left text-sm text-[#f5f5f5] hover:bg-[#17212b] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4 text-[#3390ec]" />
                <span>Информация о чате</span>
              </button>
              <button
                onClick={() => {
                  alert('Уведомления чата настроены');
                  setShowMenuDropdown(false);
                }}
                className="w-full px-3.5 py-2 text-left text-sm text-[#f5f5f5] hover:bg-[#17212b] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4 text-[#708499]" />
                <span>Настройки чата</span>
              </button>
            </div>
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
        <div className="flex justify-center my-2 select-none sticky top-1 z-10">
          <span className="tg-date-badge text-[12px] font-medium px-3 py-1 rounded-full shadow-sm">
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
              />
            ))
          ) : (
            <div className="text-center py-12 text-[#708499] text-sm">
              Сообщений пока нет. Начните беседу!
            </div>
          )}

          {/* Typing Indicator Bubble */}
          {typingUsers.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-1 text-xs text-[#3390ec] animate-pulse">
              <span>{typingUsers.join(', ')} печатает...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Message Input Area */}
      <MessageInput
        onSendMessage={sendMessage}
        onTyping={sendTyping}
        disabled={false}
      />

      {/* Chat Info Modal */}
      {showSecurityModal && (
        <Modal
          isOpen={showSecurityModal}
          onClose={() => setShowSecurityModal(false)}
          title={displayName}
          subtitle="Информация о чате"
          footer={
            <Button variant="primary" onClick={() => setShowSecurityModal(false)}>
              Готово
            </Button>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-3.5 p-3.5 bg-[#242f3d] rounded-xl border border-[#101921]">
              <div
                className={`w-14 h-14 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white text-base font-bold shadow-md`}
              >
                {activeChat.isGroup ? <Users className="w-6 h-6" /> : getInitials(displayName)}
              </div>
              <div>
                <h4 className="text-base font-semibold text-white">{displayName}</h4>
                <p className="text-[#708499] text-[12px] mt-0.5">
                  {activeChat.isGroup
                    ? `Групповой чат • ${activeChat.members.length} участников`
                    : otherMember?.isOnline ? 'в сети' : otherMember?.lastSeen || 'был(а) недавно'}
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-[#242f3d] rounded-xl border border-[#101921] space-y-2.5">
              <div>
                <label className="text-[11px] font-medium text-[#708499] block mb-0.5">
                  Тип диалога
                </label>
                <p className="text-sm font-medium text-[#f5f5f5]">
                  {activeChat.isGroup ? 'Группа' : 'Личные сообщения'}
                </p>
              </div>
              <div>
                <label className="text-[11px] font-medium text-[#708499] block mb-0.5">
                  Уведомления
                </label>
                <p className="text-xs text-[#3390ec] font-medium">Включены</p>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
