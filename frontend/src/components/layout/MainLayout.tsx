import React, { useEffect, useRef } from 'react';
import { useChat } from '../../contexts/ChatContext';
import { Sidebar } from './Sidebar';
import { ChatWindow } from '../ChatWindow';

export const MainLayout: React.FC = () => {
  const { activeChatId, selectChat } = useChat();
  const isPopStateRef = useRef(false);

  // Maintain browser history navigation for mobile back button
  useEffect(() => {
    // Set base history trap so pressing Back on phone in main menu never kicks to login
    window.history.replaceState({ app: 'messenger', view: 'chat_list' }, '');
    window.history.pushState({ app: 'messenger', view: 'chat_list' }, '');

    const handlePopState = () => {
      // If inside an open chat, pressing Back on phone returns to chat list (main menu)
      if (activeChatId) {
        isPopStateRef.current = true;
        selectChat(null);
        window.history.pushState({ app: 'messenger', view: 'chat_list' }, '');
      } else {
        // If already in chat list, keep user in chat list (never exit to login)
        window.history.pushState({ app: 'messenger', view: 'chat_list' }, '');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [activeChatId, selectChat]);

  // When opening a chat, push a chat state to history
  useEffect(() => {
    if (activeChatId) {
      if (isPopStateRef.current) {
        isPopStateRef.current = false;
      } else {
        window.history.pushState(
          { app: 'messenger', view: 'chat', chatId: activeChatId },
          ''
        );
      }
    }
  }, [activeChatId]);

  return (
    <div className="flex flex-col md:flex-row h-full w-full overflow-hidden bg-[#0b0f19] select-none">
      {/* 
        On mobile (<md):
        - Show Sidebar only when no chat is active
        - Show ChatWindow only when a chat is active
        On tablet & desktop (>=md):
        - Show both Sidebar and ChatWindow side-by-side with responsive proportions
      */}
      <div
        className={`h-full w-full md:w-80 lg:w-[360px] xl:w-[400px] shrink-0 transition-all duration-200 ${
          activeChatId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <Sidebar onChatSelected={() => {}} />
      </div>

      <div
        className={`flex-1 h-full min-w-0 transition-all duration-200 ${
          !activeChatId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <ChatWindow onBack={() => selectChat(null)} />
      </div>
    </div>
  );
};
