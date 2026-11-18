import React from 'react';
import { Chat } from '../../types';
import { getInitials, getAvatarColors, formatMessageTime, truncate } from '../../utils/formatters';
import { Users, Check, CheckCheck, BellOff } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useChat } from '../../contexts/ChatContext';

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
  const { user } = useAuth();
  const { isChatMuted } = useChat();
  const isMuted = isChatMuted(chat.id);
  const members = chat.members || [];
  const otherMember = members.find((m) => m.id !== currentUserId) || members[0];
  const displayName = chat.isGroup
    ? chat.name || 'Групповой чат'
    : otherMember?.username || chat.name || 'Чат';
  const avatarColors = getAvatarColors(displayName);

  const lastMessage = chat.lastMessage;
  const isLastMsgOutgoing = Boolean(
    (currentUserId && lastMessage?.senderId === currentUserId) ||
    (user?.username && lastMessage?.senderUsername === user.username) ||
    lastMessage?.isOutgoing
  );
  const lastMessageTime = lastMessage?.createdAt ? formatMessageTime(lastMessage.createdAt) : '';
  const effectiveSenderUsername =
    lastMessage?.senderUsername ||
    chat.members?.find((m) => m.id === lastMessage?.senderId)?.username;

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
      </div>

      {/* Info Container */}
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        {/* Top row: Title + Time */}
        <div className="flex items-center justify-between mb-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <h4
              className={`text-[15px] font-medium truncate ${
                isActive ? 'text-white' : 'text-[#f5f5f5]'
              }`}
            >
              {displayName}
            </h4>
            {isMuted && (
              <BellOff className="w-3.5 h-3.5 text-[#708499] shrink-0" />
            )}
          </div>
          <span
            className={`text-[12px] shrink-0 ml-2 ${
              isActive ? 'text-white/80' : 'text-[#708499]'
            }`}
          >
            {lastMessageTime}
          </span>
        </div>

        {/* Bottom row: Message Snippet / Badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[13px] truncate">
            {lastMessage ? (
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
                {chat.isGroup && !isLastMsgOutgoing && effectiveSenderUsername && (
                  <span className="text-white/90 font-medium shrink-0">
                    {effectiveSenderUsername}:
                  </span>
                )}
                <span className={`truncate ${isActive ? 'text-white/90' : 'text-[#708499]'}`}>
                  {lastMessage.content === '[E2EE_KEY_UNAVAILABLE]' || lastMessage.content === '[Зашифрованное E2EE сообщение]'
                    ? 'Зашифрованное сообщение'
                    : truncate(lastMessage.content || '', 36)}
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
                isMuted ? 'bg-[#708499]/80' : 'bg-[#3390ec]'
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
