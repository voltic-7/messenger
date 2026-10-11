import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import { Chat, Message, User, CreateChatPayload, WsTypingPayload, WsStatusPayload } from '../types';
import { api } from '../services/api';
import { wsClient } from '../services/websocket';
import { useAuth } from './AuthContext';

interface ChatContextType {
  chats: Chat[];
  activeChatId: string | null;
  activeChat: Chat | null;
  messages: Message[];
  isLoadingChats: boolean;
  isLoadingMessages: boolean;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  filteredChats: Chat[];
  typingUsers: string[];
  selectChat: (chatId: string | null) => void;
  sendMessage: (content: string) => Promise<void>;
  sendTyping: (isTyping: boolean) => void;
  createDirectChat: (user: User) => Promise<Chat>;
  createGroupChat: (name: string, memberIds: string[]) => Promise<Chat>;
  refreshChats: () => Promise<void>;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

// Web Audio API subtle notification sound (zero external asset dependency)
function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch {
    // AudioContext might be blocked before first user interaction
  }
}

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messagesMap, setMessagesMap] = useState<Record<string, Message[]>>({});
  const [isLoadingChats, setIsLoadingChats] = useState<boolean>(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typingMap, setTypingMap] = useState<Record<string, Record<string, boolean>>>({});

  // Load chats on authentication
  const refreshChats = useCallback(async () => {
    if (!user) return;
    setIsLoadingChats(true);
    try {
      const fetchedChats = await api.getChats();
      setChats(fetchedChats);
    } catch (err) {
      console.error('Failed to load chats:', err);
    } finally {
      setIsLoadingChats(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshChats();
    } else {
      setChats([]);
      setActiveChatId(null);
      setMessagesMap({});
    }
  }, [user, refreshChats]);

  // Load messages when active chat changes
  useEffect(() => {
    let isCurrent = true;

    async function loadChatMessages() {
      if (!activeChatId || !user) return;
      setIsLoadingMessages(true);
      try {
        const rawMsgs = await api.getMessages(activeChatId);
        const processed = rawMsgs.map((m) => ({
          ...m,
          content: m.content || m.encryptedContent || '',
          isOutgoing: m.senderId === user.id || m.senderUsername === user.username,
        }));

        if (isCurrent) {
          setMessagesMap((prev) => ({
            ...prev,
            [activeChatId]: processed,
          }));

          // Reset unread count for active chat
          setChats((prev) =>
            prev.map((c) => (c.id === activeChatId ? { ...c, unreadCount: 0 } : c))
          );
        }
      } catch (err) {
        console.error('Failed to fetch messages for chat:', activeChatId, err);
      } finally {
        if (isCurrent) {
          setIsLoadingMessages(false);
        }
      }
    }

    loadChatMessages();
    return () => {
      isCurrent = false;
    };
  }, [activeChatId, user]);

  // WebSocket event subscriptions
  useEffect(() => {
    if (!user) return;

    // Incoming message
    const unsubMsg = wsClient.on<any>('message', (incoming) => {
      const isOutgoing = incoming.senderId === user.id || incoming.senderUsername === user.username;
      const content = incoming.content || incoming.encryptedContent || '';
      const enrichedMsg: Message = {
        ...incoming,
        content,
        isOutgoing,
        status: 'read',
      };

      setMessagesMap((prev) => {
        const existing = prev[incoming.chatId] || [];
        if (existing.some((m) => m.id === incoming.id)) {
          return prev;
        }
        return {
          ...prev,
          [incoming.chatId]: [...existing, enrichedMsg],
        };
      });

      // Update last message in chat list and unread count
      setChats((prev) =>
        prev.map((c) => {
          if (c.id === incoming.chatId) {
            const isCurrentChat = c.id === activeChatId;
            return {
              ...c,
              lastMessage: enrichedMsg,
              unreadCount: isCurrentChat ? 0 : (c.unreadCount || 0) + 1,
            };
          }
          return c;
        })
      );

      if (!isOutgoing && incoming.chatId === activeChatId) {
        playNotificationSound();
      }
    });

    // Typing notification
    const unsubTyping = wsClient.on<WsTypingPayload>('typing', (payload) => {
      if (payload.userId === user.id) return;
      setTypingMap((prev) => {
        const chatTyping = { ...(prev[payload.chatId] || {}) };
        if (payload.isTyping) {
          chatTyping[payload.username] = true;
        } else {
          delete chatTyping[payload.username];
        }
        return { ...prev, [payload.chatId]: chatTyping };
      });
    });

    // Online/Offline status changes
    const unsubStatus = wsClient.on<WsStatusPayload>('status', (payload) => {
      setChats((prev) =>
        prev.map((c) => ({
          ...c,
          members: c.members.map((m) =>
            m.id === payload.userId
              ? { ...m, isOnline: payload.isOnline, lastSeen: payload.lastSeen }
              : m
          ),
        }))
      );
    });

    return () => {
      unsubMsg();
      unsubTyping();
      unsubStatus();
    };
  }, [user, activeChatId]);

  // Send message
  const sendMessage = useCallback(
    async (content: string) => {
      if (!activeChatId || !user || !content.trim()) return;

      const trimmedContent = content.trim();
      const clientMsgId = 'msg-' + Date.now();

      const optimisticMessage: Message = {
        id: clientMsgId,
        chatId: activeChatId,
        senderId: user.id,
        senderUsername: user.username,
        content: trimmedContent,
        createdAt: new Date().toISOString(),
        isRead: false,
        status: 'sending',
        isOutgoing: true,
      };

      // Optimistic UI update
      setMessagesMap((prev) => ({
        ...prev,
        [activeChatId]: [...(prev[activeChatId] || []), optimisticMessage],
      }));

      // Update chat last message
      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChatId ? { ...c, lastMessage: optimisticMessage } : c
        )
      );

      // Send through WebSocket
      wsClient.send('message', {
        chatId: activeChatId,
        content: trimmedContent,
        clientMsgId,
      });

      // Also persist to API
      try {
        const persisted = await api.sendMessage(activeChatId, trimmedContent);
        setMessagesMap((prev) => ({
          ...prev,
          [activeChatId]: (prev[activeChatId] || []).map((m) =>
            m.id === clientMsgId
              ? { ...m, id: persisted.id || m.id, status: 'sent' }
              : m
          ),
        }));
      } catch (err) {
        console.error('Failed to persist message via API:', err);
      }
    },
    [activeChatId, user]
  );

  // Send typing indicator
  const sendTyping = useCallback(
    (isTyping: boolean) => {
      if (!activeChatId || !user) return;
      wsClient.send('typing', {
        chatId: activeChatId,
        userId: user.id,
        username: user.username,
        isTyping,
      });
    },
    [activeChatId, user]
  );

  // Create 1-on-1 direct chat
  const createDirectChat = useCallback(
    async (targetUser: User): Promise<Chat> => {
      if (!user) throw new Error('Not authenticated');

      const existing = chats.find(
        (c) =>
          !c.isGroup &&
          c.members.some((m) => m.id === targetUser.id || m.username === targetUser.username)
      );
      if (existing) {
        setActiveChatId(existing.id);
        return existing;
      }

      const payload: CreateChatPayload = {
        isGroup: false,
        memberIds: [targetUser.id],
      };

      const newChat = await api.createChat(payload);
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(newChat.id);
      return newChat;
    },
    [user, chats]
  );

  // Create Group Chat
  const createGroupChat = useCallback(
    async (name: string, memberIds: string[]): Promise<Chat> => {
      if (!user) throw new Error('Not authenticated');

      const payload: CreateChatPayload = {
        isGroup: true,
        name,
        memberIds,
      };

      const newChat = await api.createChat(payload);
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(newChat.id);
      return newChat;
    },
    [user]
  );

  const selectChat = useCallback((chatId: string | null) => {
    setActiveChatId(chatId);
  }, []);

  // Filter chats by search query
  const filteredChats = useMemo(() => {
    if (!searchQuery.trim()) return chats;
    const q = searchQuery.toLowerCase().trim();
    return chats.filter((c) => {
      const chatName = c.isGroup
        ? c.name?.toLowerCase() || ''
        : c.members.find((m) => m.id !== user?.id)?.username?.toLowerCase() || '';
      return (
        chatName.includes(q) ||
        (c.lastMessage?.content && c.lastMessage.content.toLowerCase().includes(q))
      );
    });
  }, [chats, searchQuery, user?.id]);

  const activeChat = useMemo(() => {
    return chats.find((c) => c.id === activeChatId) || null;
  }, [chats, activeChatId]);

  const currentChatMessages = useMemo(() => {
    return activeChatId ? messagesMap[activeChatId] || [] : [];
  }, [activeChatId, messagesMap]);

  const currentTypingUsers = useMemo(() => {
    if (!activeChatId) return [];
    const chatTyping = typingMap[activeChatId] || {};
    return Object.keys(chatTyping);
  }, [activeChatId, typingMap]);

  return (
    <ChatContext.Provider
      value={{
        chats,
        activeChatId,
        activeChat,
        messages: currentChatMessages,
        isLoadingChats,
        isLoadingMessages,
        searchQuery,
        setSearchQuery,
        filteredChats,
        typingUsers: currentTypingUsers,
        selectChat,
        sendMessage,
        sendTyping,
        createDirectChat,
        createGroupChat,
        refreshChats,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
};
