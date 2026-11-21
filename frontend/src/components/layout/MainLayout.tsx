import React from 'react';
import { useChat } from '../../contexts/ChatContext';
import { Sidebar } from './Sidebar';
import { ChatWindow } from '../ChatWindow';

export const MainLayout: React.FC = () => {
  const { activeChatId, selectChat } = useChat();

  return (
    <div className="flex h-screen h-[100dvh] w-full max-w-full overflow-hidden bg-[#0b0f19] select-none">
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
