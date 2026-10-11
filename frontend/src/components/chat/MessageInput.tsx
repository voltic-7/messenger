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

  // Auto-resize textarea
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
    <div className="relative bg-[#17212b] border-t border-[#101921] px-3 py-2 flex flex-col select-none">
      {/* Emoji picker popover */}
      {showEmojiPicker && (
        <div className="absolute bottom-16 right-4 sm:right-16 p-3 bg-[#242f3d] border border-[#101921] rounded-2xl shadow-2xl flex flex-wrap gap-2 max-w-xs z-30 animate-pop-in">
          {COMMON_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => insertEmoji(emoji)}
              className="w-9 h-9 flex items-center justify-center text-xl hover:bg-[#17212b] rounded-xl transition-transform active:scale-90 cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Input container */}
      <div className="flex items-end gap-2 max-w-5xl w-full mx-auto">
        {/* Text Input area */}
        <div className="flex-1 min-w-0 bg-[#242f3d] rounded-2xl px-3.5 py-2 flex items-center gap-2 border border-transparent focus-within:border-[#3390ec]/50 transition-colors">
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={handleTextChange}
            onKeyDown={handleKeyDown}
            placeholder="Написать сообщение..."
            disabled={disabled}
            className="flex-1 bg-transparent text-[#f5f5f5] placeholder-[#708499] text-[15px] focus:outline-none resize-none leading-relaxed max-h-36 py-0.5"
          />

          {/* Emoji button */}
          <button
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className={`p-1.5 rounded-full transition-colors shrink-0 cursor-pointer ${
              showEmojiPicker ? 'text-[#3390ec]' : 'text-[#708499] hover:text-[#f5f5f5]'
            }`}
            title="Эмодзи"
          >
            <Smile className="w-5 h-5" />
          </button>
        </div>

        {/* Send button */}
        <button
          type="button"
          onClick={handleSend}
          disabled={disabled || !text.trim()}
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mb-0.5 shadow-md transition-all cursor-pointer ${
            text.trim()
              ? 'bg-[#3390ec] hover:bg-[#2b7ec9] text-white active:scale-95'
              : 'bg-[#242f3d] text-[#708499] opacity-60 cursor-not-allowed'
          }`}
          title="Отправить сообщение"
        >
          <Send className="w-4 h-4 ml-0.5" />
        </button>
      </div>
    </div>
  );
};
