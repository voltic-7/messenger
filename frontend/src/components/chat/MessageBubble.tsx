import React from 'react';
import { Message } from '../../types';
import { formatMessageTime, getUsernameColor, getInitials, getAvatarColors } from '../../utils/formatters';
import { Check, CheckCheck, Clock, AlertCircle, Lock } from 'lucide-react';

interface MessageBubbleProps {
  message: Message;
  isOutgoing: boolean;
  showSenderHeader?: boolean;
  onRetry?: (messageId: string) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOutgoing,
  showSenderHeader = false,
  onRetry,
}) => {
  const renderStatus = () => {
    if (!isOutgoing) return null;
    if (message.status === 'sending') {
      return <Clock className="w-3 h-3 text-[#6c98c6]" />;
    }
    if (message.status === 'failed') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRetry?.(message.id);
          }}
          title="Не удалось отправить. Нажмите, чтобы повторить"
          className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 transition-colors cursor-pointer pointer-events-auto select-none"
        >
          <AlertCircle className="w-3.5 h-3.5 stroke-[2.5]" />
          <span className="text-[10px] underline font-medium">Повторить</span>
        </button>
      );
    }
    if (message.status === 'read' || message.isRead) {
      return <CheckCheck className="w-3.5 h-3.5 text-[#4fae6a]" />;
    }
    return <Check className="w-3.5 h-3.5 text-[#6c98c6]" />;
  };

  const displayName = message.senderUsername || (showSenderHeader && !isOutgoing ? 'Участник' : '');
  const senderColor = getUsernameColor(displayName);
  const avatarColors = getAvatarColors(displayName);

  return (
    <div
      className={`flex items-end gap-2 mb-2 px-2 select-text group ${
        isOutgoing ? 'justify-end' : 'justify-start'
      }`}
    >
      {/* Group Sender Avatar on incoming messages */}
      {!isOutgoing && showSenderHeader && displayName && (
        <div
          className={`w-7 h-7 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white text-[11px] font-semibold shrink-0 mb-0.5 select-none shadow-sm`}
        >
          {getInitials(displayName)}
        </div>
      )}

      {/* Bubble Container */}
      <div
        className={`relative max-w-[85%] sm:max-w-[70%] px-3.5 py-2 shadow-sm text-[14.5px] leading-relaxed transition-all duration-100 ${
          isOutgoing
            ? 'bg-[#2b5278] text-white rounded-2xl bubble-tail-out'
            : 'bg-[#182533] text-[#f5f5f5] rounded-2xl bubble-tail-in'
        } ${message.status === 'failed' ? 'border border-rose-500/50' : ''}`}
      >
        {/* Sender Name in Group */}
        {showSenderHeader && !isOutgoing && displayName && (
          <div
            className="text-[13px] font-medium mb-0.5 select-none"
            style={{ color: senderColor }}
          >
            @{displayName}
          </div>
        )}

        {/* Message Content */}
        {message.content === '[E2EE_KEY_UNAVAILABLE]' || message.content === '[Зашифрованное E2EE сообщение]' ? (
          <div className="flex items-center gap-1.5 text-[12.5px] text-[#8ea4be] italic py-0.5 select-none pr-14">
            <Lock className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
            <span>Сообщение отправлено до вашего вступления в группу</span>
          </div>
        ) : (
          <div className="break-words whitespace-pre-wrap select-text pr-14">
            {message.content}
          </div>
        )}

        {/* Time and Status in Bottom Right Corner (Telegram Style) */}
        <div
          className={`absolute bottom-1.5 right-2 flex items-center gap-1 text-[11px] select-none ${
            message.status === 'failed'
              ? 'text-rose-400'
              : isOutgoing
              ? 'text-[#6c98c6]'
              : 'text-[#708499]'
          }`}
        >
          <span title="E2EE зашифровано">{formatMessageTime(message.createdAt)}</span>
          {renderStatus()}
        </div>
      </div>
    </div>
  );
};
