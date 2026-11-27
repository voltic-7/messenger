import React, { useEffect, useRef } from 'react';
import { useChat } from '../../contexts/ChatContext';
import { Sidebar } from './Sidebar';
import { ChatWindow } from '../ChatWindow';

export const MainLayout: React.FC = () => {
  const { activeChatId, selectChat } = useChat();
  const activeChatIdRef = useRef<string | null>(activeChatId);
  activeChatIdRef.current = activeChatId;
  const isPopStateRef = useRef(false);

  // Set up browser history navigation once for mobile back button
  useEffect(() => {
    window.history.replaceState({ app: 'messenger', view: 'chat_list' }, '');

    const handlePopState = (e: PopStateEvent) => {
      if (e.state?.view === 'drawer') {
        return;
      }
      if (activeChatIdRef.current) {
        isPopStateRef.current = true;
        selectChat(null);
      } else {
        window.history.pushState({ app: 'messenger', view: 'chat_list' }, '');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [selectChat]);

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
