import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Send, Smile } from 'lucide-react';

interface MessageInputProps {
  onSendMessage: (content: string) => void;
  disabled?: boolean;
}

const COMMON_EMOJIS = ['👍', '❤️', '🔥', '🚀', '🔒', '🔑', '🤝', '😊', '🎉', '🛡️', '⚡', '💻', '✨', '👋', '😎', '👌'];

export const MessageInput: React.FC<MessageInputProps> = ({
  onSendMessage,
  disabled = false,
}) => {
  const [text, setText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    }
  };

  useEffect(() => {
    adjustHeight();
  }, [text]);

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
  };

  const handleSend = useCallback(() => {
    if (!text.trim() || disabled) return;
    onSendMessage(text.trim());
    setText('');
    setShowEmojiPicker(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }, [text, disabled, onSendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const insertEmoji = (emoji: string) => {
    setText((prev) => prev + emoji);
    setShowEmojiPicker(false);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  return (
    <div className="relative bg-[#0f172a] border-t border-[#1e293b] px-2.5 sm:px-4 py-2 pb-[max(0.625rem,env(safe-area-inset-bottom,0.5rem))] flex flex-col select-none">
      {showEmojiPicker && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setShowEmojiPicker(false)}
          />
          <div className="absolute bottom-16 left-2 right-2 sm:left-auto sm:right-16 p-3 bg-[#17223b] border border-[#1e293b] rounded-2xl shadow-2xl flex flex-wrap gap-2 max-w-sm sm:max-w-xs z-30 animate-pop-in">
            {COMMON_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                onClick={() => insertEmoji(emoji)}
                className="w-9 h-9 flex items-center justify-center text-xl hover:bg-[#0f172a] rounded-xl transition-transform active:scale-90 cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="flex items-end gap-2 max-w-4xl w-full mx-auto">
        <div className="flex-1 min-w-0 bg-[#17223b] rounded-2xl px-3.5 py-2 flex items-center gap-2 border border-[#1e293b] focus-within:border-[#0066ff]/60 transition-colors">
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={handleTextChange}
            onKeyDown={handleKeyDown}
            placeholder="Написать сообщение..."
            disabled={disabled}
            className="flex-1 bg-transparent text-[#f8fafc] placeholder-[#64748b] text-[16px] sm:text-[15px] focus:outline-none resize-none leading-relaxed max-h-36 py-0.5"
          />

          <button
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className={`min-w-[36px] min-h-[36px] flex items-center justify-center p-1 rounded-full transition-colors shrink-0 cursor-pointer relative z-30 ${
              showEmojiPicker ? 'text-[#0066ff]' : 'text-[#94a3b8] hover:text-[#f8fafc]'
            }`}
            title="Эмодзи"
            aria-label="Выбрать эмодзи"
          >
            <Smile className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleSend}
          disabled={disabled || !text.trim()}
          className={`w-10 h-10 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center shrink-0 mb-0.5 shadow-md transition-all cursor-pointer ${
            text.trim()
              ? 'bg-[#0066ff] hover:bg-[#0052cc] text-white active:scale-95 shadow-[#0066ff]/20'
              : 'bg-[#17223b] text-[#64748b] opacity-60 cursor-not-allowed border border-[#1e293b]'
          }`}
          title="Отправить сообщение"
          aria-label="Отправить сообщение"
        >
          <Send className="w-4 h-4 ml-0.5" />
        </button>
      </div>
    </div>
  );
};
