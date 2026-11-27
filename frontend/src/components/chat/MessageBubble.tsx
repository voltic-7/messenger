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
      return <Clock className="w-3 h-3 text-blue-200" />;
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
          className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200 transition-colors cursor-pointer pointer-events-auto select-none"
        >
          <AlertCircle className="w-3.5 h-3.5 stroke-[2.5]" />
          <span className="text-[10px] underline font-medium">Повторить</span>
        </button>
      );
    }
    if (message.status === 'read' || message.isRead) {
      return <CheckCheck className="w-3.5 h-3.5 text-emerald-300" />;
    }
    return <Check className="w-3.5 h-3.5 text-blue-200" />;
  };

  const displayName = message.senderUsername || (showSenderHeader && !isOutgoing ? 'Участник' : '');
  const senderColor = getUsernameColor(displayName);
  const avatarColors = getAvatarColors(displayName);

  const isKeyUnavailable = message.content === '[E2EE_KEY_UNAVAILABLE]';
  const isUndecryptable = message.content === '[Зашифрованное E2EE сообщение]';
  const isEncryptedStub = isKeyUnavailable || isUndecryptable;

  const encryptedStubLabel = isKeyUnavailable
    ? showSenderHeader
      ? 'Сообщение отправлено до вашего вступления в группу'
      : 'Ключ шифрования для этого сообщения недоступен'
    : 'Не удалось расшифровать сообщение';

  const metaClasses = `inline-flex items-center gap-1 text-[11px] leading-none select-none ${
    message.status === 'failed'
      ? 'text-rose-400'
      : isOutgoing
      ? 'text-blue-100/85'
      : 'text-[#94a3b8]'
  }`;

  return (
    <div
      className={`flex items-end gap-2 mb-2 px-2 select-text group ${
        isOutgoing ? 'justify-end' : 'justify-start'
      }`}
    >
      {!isOutgoing && showSenderHeader && displayName && (
        <div
          className={`w-7 h-7 rounded-full bg-gradient-to-br ${avatarColors.from} ${avatarColors.to} flex items-center justify-center text-white text-[11px] font-semibold shrink-0 mb-0.5 select-none shadow-sm`}
        >
          {getInitials(displayName)}
        </div>
      )}

      <div
        className={`relative max-w-[85%] sm:max-w-[76%] md:max-w-[70%] lg:max-w-[65%] px-3.5 py-2 shadow-sm text-[14px] sm:text-[14.5px] leading-relaxed transition-all duration-100 ${
          isOutgoing
            ? 'bg-gradient-to-r from-[#0066ff] to-[#0055eb] text-white rounded-2xl bubble-tail-out shadow-blue-900/20'
            : 'bg-[#17223b] text-[#f8fafc] border border-[#1e293b]/70 rounded-2xl bubble-tail-in'
        } ${message.status === 'failed' ? 'border border-rose-500/50' : ''}`}
      >
        {showSenderHeader && !isOutgoing && displayName && (
          <div
            className="text-[13px] font-medium mb-0.5 select-none"
            style={{ color: senderColor }}
          >
            @{displayName}
          </div>
        )}

        {isEncryptedStub ? (
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 py-0.5">
            <div className="flex items-center gap-1.5 text-[12.5px] text-[#94a3b8] italic select-none">
              <Lock className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
              <span>{encryptedStubLabel}</span>
            </div>
            <div className={metaClasses}>
              <span title="E2EE зашифровано">{formatMessageTime(message.createdAt)}</span>
              {renderStatus()}
            </div>
          </div>
        ) : (
          <div className="flow-root break-words whitespace-pre-wrap select-text">
            <span>{message.content}</span>
            <span className={`float-right ml-2.5 mt-2 -mb-0.5 ${metaClasses}`}>
              <span title="E2EE зашифровано">{formatMessageTime(message.createdAt)}</span>
              {renderStatus()}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
