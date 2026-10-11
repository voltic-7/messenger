import React from 'react';
import { Message } from '../../types';
import { formatMessageTime, getUsernameColor, getInitials, getAvatarColors } from '../../utils/formatters';
import { Check, CheckCheck, Clock } from 'lucide-react';

interface MessageBubbleProps {
  message: Message;
  isOutgoing: boolean;
  showSenderHeader?: boolean;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOutgoing,
  showSenderHeader = false,
}) => {
  const renderStatus = () => {
    if (!isOutgoing) return null;
    if (message.status === 'sending') {
      return <Clock className="w-3 h-3 text-[#6c98c6]" />;
    }
    if (message.status === 'read' || message.status === 'delivered') {
      return <CheckCheck className="w-3.5 h-3.5 text-[#4fae6a]" />;
    }
    return <Check className="w-3.5 h-3.5 text-[#6c98c6]" />;
  };

  const senderColor = getUsernameColor(message.senderUsername);
  const avatarColors = getAvatarColors(message.senderUsername);

  return (
    <div
      className={`flex items-end gap-2 mb-2 px-2 select-text group ${
        isOutgoing ? 'justify-end' : 'justify-start'
      }`}
    >
      {/* Group Sender Avatar on incoming messages */}
      {!isOutgoing && showSenderHeader && message.senderUsername && (
        <div
          className={`w-7 h-7 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white text-[11px] font-semibold shrink-0 mb-0.5 select-none shadow-sm`}
        >
          {getInitials(message.senderUsername)}
        </div>
      )}

      {/* Bubble Container */}
      <div
        className={`relative max-w-[85%] sm:max-w-[70%] px-3.5 py-2 shadow-sm text-[14.5px] leading-relaxed transition-all duration-100 ${
          isOutgoing
            ? 'bg-[#2b5278] text-white rounded-2xl bubble-tail-out'
            : 'bg-[#182533] text-[#f5f5f5] rounded-2xl bubble-tail-in'
        }`}
      >
        {/* Sender Name in Group */}
        {showSenderHeader && !isOutgoing && message.senderUsername && (
          <div
            className="text-[13px] font-medium mb-0.5 select-none"
            style={{ color: senderColor }}
          >
            @{message.senderUsername}
          </div>
        )}

        {/* Message Content */}
        <div className="break-words whitespace-pre-wrap select-text pr-14">
          {message.content}
        </div>

        {/* Time and Status in Bottom Right Corner (Telegram Style) */}
        <div
          className={`absolute bottom-1.5 right-2 flex items-center gap-1 text-[11px] select-none pointer-events-none ${
            isOutgoing ? 'text-[#6c98c6]' : 'text-[#708499]'
          }`}
        >
          <span title="E2EE зашифровано">{formatMessageTime(message.createdAt)}</span>
          {renderStatus()}
        </div>
      </div>
    </div>
  );
};
