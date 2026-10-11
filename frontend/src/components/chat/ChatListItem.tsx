import React from 'react';
import { Chat } from '../../types';
import { getInitials, getAvatarColors, formatMessageTime, truncate } from '../../utils/formatters';
import { Users, Check, CheckCheck } from 'lucide-react';

interface ChatListItemProps {
  chat: Chat;
  isActive: boolean;
  onClick: () => void;
  currentUserId?: string;
}

export const ChatListItem: React.FC<ChatListItemProps> = ({
  chat,
  isActive,
  onClick,
  currentUserId,
}) => {
  const otherMember = chat.members.find((m) => m.id !== currentUserId) || chat.members[0];
  const displayName = chat.isGroup ? chat.name || 'Групповой чат' : otherMember?.username || 'Чат';
  const isOnline = !chat.isGroup && otherMember?.isOnline;
  const avatarColors = getAvatarColors(displayName);

  const isTyping = chat.typingUsers && chat.typingUsers.length > 0;
  const lastMessage = chat.lastMessage;
  const isLastMsgOutgoing = lastMessage?.senderId === currentUserId;
  const lastMessageTime = lastMessage?.createdAt ? formatMessageTime(lastMessage.createdAt) : '';

  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-3 transition-colors duration-100 cursor-pointer select-none group ${
        isActive
          ? 'bg-[#2b5278] text-white'
          : 'hover:bg-[#202b36] text-[#f5f5f5]'
      }`}
    >
      {/* 100% Circular Telegram Avatar */}
      <div className="relative shrink-0">
        <div
          className={`w-12 h-12 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white font-semibold text-[15px] shadow-sm`}
        >
          {chat.isGroup ? <Users className="w-5 h-5 text-white/90" /> : getInitials(displayName)}
        </div>
        {/* Telegram Green Online Dot */}
        {isOnline && (
          <span
            className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-[#4fae6a] rounded-full border-2 border-[#17212b]"
            title="В сети"
          />
        )}
      </div>

      {/* Info Container */}
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        {/* Top row: Title + Time */}
        <div className="flex items-center justify-between mb-0.5">
          <h4
            className={`text-[15px] font-medium truncate ${
              isActive ? 'text-white' : 'text-[#f5f5f5]'
            }`}
          >
            {displayName}
          </h4>
          <span
            className={`text-[12px] shrink-0 ml-2 ${
              isActive ? 'text-white/80' : 'text-[#708499]'
            }`}
          >
            {lastMessageTime}
          </span>
        </div>

        {/* Bottom row: Message Snippet / Typing + Status / Badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[13px] truncate">
            {isTyping ? (
              <span className="text-[#3390ec] font-normal flex items-center gap-1">
                <span>печатает</span>
                <span className="inline-flex gap-0.5">
                  <span className="w-1 h-1 bg-[#3390ec] rounded-full animate-bounce" />
                  <span className="w-1 h-1 bg-[#3390ec] rounded-full animate-bounce [animation-delay:0.2s]" />
                  <span className="w-1 h-1 bg-[#3390ec] rounded-full animate-bounce [animation-delay:0.4s]" />
                </span>
              </span>
            ) : lastMessage ? (
              <div className="flex items-center gap-1 truncate text-[#708499]">
                {/* Outgoing checkmarks in last message preview */}
                {isLastMsgOutgoing && (
                  <span className="shrink-0 text-[#4fae6a]">
                    {lastMessage.status === 'read' ? (
                      <CheckCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                  </span>
                )}
                {/* Group message sender prefix */}
                {chat.isGroup && !isLastMsgOutgoing && lastMessage.senderUsername && (
                  <span className="text-white/90 font-medium shrink-0">
                    {lastMessage.senderUsername}:
                  </span>
                )}
                <span className={`truncate ${isActive ? 'text-white/90' : 'text-[#708499]'}`}>
                  {truncate(lastMessage.content || '', 36)}
                </span>
              </div>
            ) : (
              <span className="text-[#708499] text-[13px] italic">Нет сообщений</span>
            )}
          </div>

          {/* Telegram Unread Badge */}
          {!!chat.unreadCount && chat.unreadCount > 0 && (
            <span
              className={`shrink-0 min-w-5 h-5 px-1.5 text-white text-[11px] font-bold rounded-full flex items-center justify-center ${
                isActive ? 'bg-[#3390ec]' : 'bg-[#3390ec]'
              }`}
            >
              {chat.unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
};
