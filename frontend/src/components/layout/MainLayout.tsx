import React from 'react';
import { useChat } from '../../contexts/ChatContext';
import { Sidebar } from './Sidebar';
import { ChatWindow } from '../ChatWindow';

export const MainLayout: React.FC = () => {
  const { activeChatId, selectChat } = useChat();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0b0f19]">
      {/* 
        On mobile (<md):
        - Show Sidebar only when no chat is active
        - Show ChatWindow only when a chat is active
        On tablet & desktop (>=md):
        - Show both Sidebar and ChatWindow side-by-side
      */}
      <div
        className={`h-full w-full md:w-auto ${
          activeChatId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <Sidebar onChatSelected={() => {}} />
      </div>

      <div
        className={`flex-1 h-full ${
          !activeChatId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <ChatWindow onBack={() => selectChat(null)} />
      </div>
    </div>
  );
};
