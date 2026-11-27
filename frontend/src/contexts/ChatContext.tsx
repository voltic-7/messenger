import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { Chat, Message, User, CreateChatPayload, EncryptedPayload } from '../types';
import { api } from '../services/api';
import { wsClient } from '../services/websocket';
import { useAuth } from './AuthContext';
import { CryptoService } from '../security/crypto/crypto';
import { createLogger } from '../utils/logger';

const log = createLogger('Chat');
const cryptoLog = createLogger('Crypto');
const wsLog = createLogger('WS');

const MESSAGES_PAGE_SIZE = 50;

interface ChatContextType {
  chats: Chat[];
  activeChatId: string | null;
  activeChat: Chat | null;
  messages: Message[];
  isLoadingChats: boolean;
  isLoadingMessages: boolean;
  isLoadingOlderMessages: boolean;
  hasMoreMessages: boolean;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  filteredChats: Chat[];
  selectChat: (chatId: string | null) => void;
  loadOlderMessages: () => Promise<void>;
  sendMessage: (content: string) => Promise<void>;
  retryMessage: (messageId: string) => Promise<void>;
  createDirectChat: (user: User) => Promise<Chat>;
  createGroupChat: (name: string, memberIds: string[]) => Promise<Chat>;
  addChatMembers: (chatId: string, userIds: string[]) => Promise<void>;
  refreshChats: (silent?: boolean) => Promise<void>;
  isChatMuted: (chatId: string) => boolean;
  toggleChatNotifications: (chatId: string) => void;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

function playNotificationSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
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

function enrichMessage(
  rawMsg: Partial<Message> & Record<string, any>,
  decryptedContent: string,
  rawContent: string,
  currentUserId?: string,
  currentUsername?: string,
  chatMembers?: User[],
  isCurrentChat: boolean = false
): Message {
  const senderId = rawMsg.senderId || rawMsg.sender_id || rawMsg.from_user_id || null;
  const senderMember = chatMembers?.find((m) => m.id === senderId);
  const resolvedSenderUsername =
    rawMsg.senderUsername || rawMsg.sender_username || senderMember?.username;
  const isOutgoing = Boolean(
    (currentUserId && senderId === currentUserId) ||
    (currentUsername && resolvedSenderUsername === currentUsername) ||
    rawMsg.isOutgoing
  );

  const isRead = isOutgoing
    ? Boolean(rawMsg.isRead || rawMsg.is_read)
    : Boolean(isCurrentChat || rawMsg.isRead || rawMsg.is_read);

  const status = isRead
    ? 'read'
    : (isOutgoing ? (rawMsg.status || 'delivered') : 'delivered');

  return {
    ...rawMsg,
    id: rawMsg.id || rawMsg.message_id || `msg-${Date.now()}`,
    chatId: rawMsg.chatId || rawMsg.chat_id || '',
    senderId,
    senderUsername: resolvedSenderUsername,
    content: decryptedContent,
    encryptedContent: rawContent,
    createdAt: rawMsg.createdAt || rawMsg.created_at || new Date().toISOString(),
    isOutgoing,
    isRead,
    status,
  };
}

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, keysData, sessionAesKey } = useAuth();
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messagesMap, setMessagesMap] = useState<Record<string, Message[]>>({});
  const [hasMoreMap, setHasMoreMap] = useState<Record<string, boolean>>({});
  const [isLoadingChats, setIsLoadingChats] = useState<boolean>(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [mutedChatIds, setMutedChatIds] = useState<Set<string>>(() => {
    try {
      if (typeof window !== 'undefined' && user?.id) {
        const stored = localStorage.getItem(`messenger_muted_chats_${user.id}`);
        if (stored) {
          return new Set(JSON.parse(stored));
        }
      }
    } catch {}
    return new Set<string>();
  });

  useEffect(() => {
    if (!user?.id) {
      setMutedChatIds(new Set());
      return;
    }
    try {
      const stored = localStorage.getItem(`messenger_muted_chats_${user.id}`);
      setMutedChatIds(stored ? new Set(JSON.parse(stored)) : new Set());
    } catch {
      setMutedChatIds(new Set());
    }
  }, [user?.id]);

  const mutedChatIdsRef = useRef<Set<string>>(mutedChatIds);
  mutedChatIdsRef.current = mutedChatIds;

  const isChatMuted = useCallback(
    (chatId: string) => mutedChatIds.has(chatId),
    [mutedChatIds]
  );

  const toggleChatNotifications = useCallback(
    (chatId: string) => {
      setMutedChatIds((prev) => {
        const next = new Set(prev);
        if (next.has(chatId)) {
          next.delete(chatId);
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'default'
          ) {
            Notification.requestPermission().catch(() => {});
          }
        } else {
          next.add(chatId);
        }
        if (user?.id) {
          try {
            localStorage.setItem(
              `messenger_muted_chats_${user.id}`,
              JSON.stringify(Array.from(next))
            );
          } catch {}
        }
        return next;
      });
    },
    [user?.id]
  );

  // Refs prevent stale closures inside async callbacks, timers, and WS handlers
  const chatsRef = useRef<Chat[]>(chats);
  chatsRef.current = chats;
  const activeChatIdRef = useRef<string | null>(activeChatId);
  activeChatIdRef.current = activeChatId;
  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const messagesMapRef = useRef<Record<string, Message[]>>(messagesMap);
  messagesMapRef.current = messagesMap;
  const unreadTabCountRef = useRef<number>(0);

  /**
   * Strict E2EE encryption: never downgrades silently to plaintext or sender-only AES key.
   */
  const encryptMessageContent = useCallback(
    async (plaintext: string, targetChat: Chat): Promise<string> => {
      const ephemeralAes = await CryptoService.generateAesKey();
      const aesSerialized = await CryptoService.encryptAesGcm(
        ephemeralAes,
        plaintext,
        keysData?.keyFingerprint
      );
      const aesPayload: EncryptedPayload = JSON.parse(aesSerialized);

      if (!targetChat.isGroup) {
        const members = targetChat.members || [];
        const otherMember = members.find((m) => m.id !== user?.id) || members[0];

        let recipientPubKeyPem = otherMember?.publicKey || null;
        if (!recipientPubKeyPem && otherMember?.id) {
          if (otherMember.id === user?.id && keysData?.publicKeyPem) {
            recipientPubKeyPem = keysData.publicKeyPem;
          } else {
            recipientPubKeyPem = await api.getUserPublicKey(otherMember.id);
          }
        }

        if (!recipientPubKeyPem) {
          throw new Error('E2EE public key for recipient is missing');
        }

        const recipientPubKey = await CryptoService.importPublicKeyPem(recipientPubKeyPem);
        const wrappedKey = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, recipientPubKey);

        let senderWrappedKey: string | undefined;
        if (keysData?.publicKeyPem) {
          const senderPubKey = await CryptoService.importPublicKeyPem(keysData.publicKeyPem);
          senderWrappedKey = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, senderPubKey);
        }

        const fullPayload: EncryptedPayload = {
          ...aesPayload,
          wrappedKey,
          senderWrappedKey,
        };
        return JSON.stringify(fullPayload);
      }

      const recipientKeys: Record<string, string> = {};
      for (const member of (targetChat.members || [])) {
        let pubKeyPem: string | null | undefined = member.publicKey;
        if (!pubKeyPem && member.id) {
          pubKeyPem = await api.getUserPublicKey(member.id);
        }
        if (pubKeyPem) {
          const memberPubKey = await CryptoService.importPublicKeyPem(pubKeyPem);
          recipientKeys[member.id] = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, memberPubKey);
        }
      }

      if (user?.id && keysData?.publicKeyPem && !recipientKeys[user.id]) {
        const senderPubKey = await CryptoService.importPublicKeyPem(keysData.publicKeyPem);
        recipientKeys[user.id] = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, senderPubKey);
      }

      if (Object.keys(recipientKeys).length === 0) {
        throw new Error('No recipient public keys available for group encryption');
      }

      const fullPayload: EncryptedPayload = {
        ...aesPayload,
        recipientKeys,
      };
      return JSON.stringify(fullPayload);
    },
    [user?.id, keysData]
  );

  const decryptMessageContent = useCallback(
    async (rawContent: string): Promise<string> => {
      if (!rawContent || typeof rawContent !== 'string' || !rawContent.trim().startsWith('{')) {
        return rawContent;
      }

      let payload: EncryptedPayload;
      try {
        payload = JSON.parse(rawContent);
      } catch {
        return rawContent;
      }

      if (!payload || !payload.ciphertext || !payload.iv) {
        return rawContent;
      }

      if (payload.recipientKeys && user?.id) {
        const myWrappedKey = payload.recipientKeys[user.id];
        if (myWrappedKey && keysData?.privateKeyPem) {
          try {
            const privKey = await CryptoService.importPrivateKeyPem(keysData.privateKeyPem);
            const unwrappedAes = await CryptoService.decryptSessionKeyWithRsa(myWrappedKey, privKey);
            return await CryptoService.decryptAesGcm(unwrappedAes, rawContent);
          } catch (rsaErr) {
            cryptoLog.warn('Group RSA unwrapping failed:', rsaErr);
          }
        }
        if (!myWrappedKey) {
          return '[E2EE_KEY_UNAVAILABLE]';
        }
      }

      if ((payload.wrappedKey || payload.senderWrappedKey) && keysData?.privateKeyPem) {
        try {
          const privKey = await CryptoService.importPrivateKeyPem(keysData.privateKeyPem);
          const keysToTry = [payload.senderWrappedKey, payload.wrappedKey].filter(Boolean) as string[];

          for (const wrappedKeyStr of keysToTry) {
            try {
              const unwrappedAes = await CryptoService.decryptSessionKeyWithRsa(wrappedKeyStr, privKey);
              return await CryptoService.decryptAesGcm(unwrappedAes, rawContent);
            } catch {
              // Try next key if this one wasn't for this private key
            }
          }
        } catch (rsaErr) {
          cryptoLog.warn('RSA unwrapping attempt failed:', rsaErr);
        }
      }

      if (sessionAesKey) {
        try {
          return await CryptoService.decryptAesGcm(sessionAesKey, rawContent);
        } catch {
          // Continue to unavailable marker
        }
      }

      return rawContent.length > 60 && rawContent.includes('ciphertext')
        ? '[Зашифрованное E2EE сообщение]'
        : rawContent;
    },
    [user?.id, keysData?.privateKeyPem, sessionAesKey]
  );

  const decryptMessageBatch = useCallback(
    async (rawMsgs: Message[], targetChatId: string, members?: User[], markAsCurrent: boolean = false) => {
      const currentUser = userRef.current;
      if (!currentUser) return [];
      return await Promise.all(
        rawMsgs.map(async (m) => {
          const rawContent = m.encryptedContent || m.content || '';
          const decryptedContent = await decryptMessageContent(rawContent);
          return enrichMessage(
            { ...m, chatId: m.chatId || targetChatId },
            decryptedContent,
            rawContent,
            currentUser.id,
            currentUser.username,
            members,
            markAsCurrent
          );
        })
      );
    },
    [decryptMessageContent]
  );

  const refreshChats = useCallback(async (silent = false) => {
    if (!user) return;
    if (!silent) setIsLoadingChats(true);
    try {
      const fetchedChats = await api.getChats();
      const decryptedChats = await Promise.all(
        fetchedChats.map(async (c) => {
          if (c.lastMessage?.content) {
            const rawContent = c.lastMessage.encryptedContent || c.lastMessage.content;
            const dec = await decryptMessageContent(rawContent);
            return {
              ...c,
              lastMessage: enrichMessage(
                c.lastMessage,
                dec,
                rawContent,
                user.id,
                user.username,
                c.members,
                false
              ),
            };
          }
          return c;
        })
      );
      setChats(decryptedChats);
    } catch (err) {
      log.error('Failed to load chats:', err);
      if (!silent) setChats([]);
    } finally {
      if (!silent) setIsLoadingChats(false);
    }
  }, [user, decryptMessageContent]);

  useEffect(() => {
    if (user) {
      refreshChats();
    } else {
      setChats([]);
      setActiveChatId(null);
      setMessagesMap({});
      setHasMoreMap({});
    }
  }, [user, keysData?.privateKeyPem, refreshChats]);

  // Load and decrypt messages when active chat changes
  useEffect(() => {
    let isCurrent = true;

    async function loadChatMessages() {
      if (!activeChatId || !user) return;
      setIsLoadingMessages(true);
      try {
        const rawMsgs = await api.getMessages(activeChatId, MESSAGES_PAGE_SIZE);
        const hasUnread = rawMsgs.some((m) => {
          const sId = m.senderId || (m as any).sender_id || (m as any).from_user_id;
          const isOut = Boolean((user.id && sId === user.id) || m.isOutgoing);
          return !isOut && !m.isRead && !(m as any).is_read;
        });

        const currentChat = chatsRef.current.find((c) => c.id === activeChatId);
        const processed = await decryptMessageBatch(rawMsgs, activeChatId, currentChat?.members, true);

        if (!isCurrent) return;

        setMessagesMap((prev) => ({
          ...prev,
          [activeChatId]: processed,
        }));
        setHasMoreMap((prev) => ({
          ...prev,
          [activeChatId]: rawMsgs.length >= MESSAGES_PAGE_SIZE,
        }));

        const latestMsg = processed.length > 0 ? processed[processed.length - 1] : undefined;
        setChats((prev) =>
          prev.map((c) =>
            c.id === activeChatId
              ? { ...c, unreadCount: 0, ...(latestMsg ? { lastMessage: latestMsg } : {}) }
              : c
          )
        );

        if (hasUnread) {
          wsClient.send('chat.read', { chatId: activeChatId });
          api.markChatAsRead(activeChatId).catch(() => {});
        }
      } catch (err) {
        log.error('Failed to fetch messages for chat:', activeChatId, err);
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
  }, [activeChatId, user, decryptMessageBatch]);

  const loadOlderMessages = useCallback(async () => {
    const targetChatId = activeChatIdRef.current;
    if (!targetChatId || !userRef.current || isLoadingOlderMessages) return;
    if (hasMoreMap[targetChatId] === false) return;

    const currentList = messagesMapRef.current[targetChatId] || [];
    if (currentList.length === 0) return;

    const oldest = currentList[0];
    setIsLoadingOlderMessages(true);
    try {
      const olderRaw = await api.getMessages(targetChatId, MESSAGES_PAGE_SIZE, oldest.createdAt);
      const currentChat = chatsRef.current.find((c) => c.id === targetChatId);
      const processed = await decryptMessageBatch(olderRaw, targetChatId, currentChat?.members, true);

      setHasMoreMap((prev) => ({
        ...prev,
        [targetChatId]: olderRaw.length >= MESSAGES_PAGE_SIZE,
      }));

      if (processed.length > 0) {
        setMessagesMap((prev) => {
          const existing = prev[targetChatId] || [];
          const existingIds = new Set(existing.map((m) => m.id));
          const uniqueOlder = processed.filter((m) => !existingIds.has(m.id));
          if (uniqueOlder.length === 0) return prev;
          return {
            ...prev,
            [targetChatId]: [...uniqueOlder, ...existing],
          };
        });
      }
    } catch (err) {
      log.error('Failed to load older messages:', err);
    } finally {
      setIsLoadingOlderMessages(false);
    }
  }, [hasMoreMap, isLoadingOlderMessages, decryptMessageBatch]);

  // WebSocket event subscriptions with real-time E2EE decryption
  useEffect(() => {
    if (!user) return;

    const updateChatLastMessage = (
      chatId: string,
      matchIds: string[],
      updater: (lastMsg: Message) => Message
    ) => {
      setChats((prev) =>
        prev.map((c) => {
          if (c.id === chatId && c.lastMessage && matchIds.includes(c.lastMessage.id)) {
            return { ...c, lastMessage: updater(c.lastMessage) };
          }
          return c;
        })
      );
    };

    const handleIncomingMessage = async (incoming: any) => {
      const incomingChatId = incoming.chatId || incoming.chat_id;
      if (!incomingChatId) return;

      const currentActiveId = activeChatIdRef.current;
      const isCurrentChat = incomingChatId === currentActiveId;
      const currentUser = userRef.current;
      if (!currentUser) return;

      const targetChat = chatsRef.current.find((c) => c.id === incomingChatId) || null;
      const rawContent = incoming.content || incoming.encryptedContent || '';
      const decryptedContent = await decryptMessageContent(rawContent);

      const enrichedMsg = enrichMessage(
        incoming,
        decryptedContent,
        rawContent,
        currentUser.id,
        currentUser.username,
        targetChat?.members,
        isCurrentChat
      );

      setMessagesMap((prev) => {
        const existing = prev[incomingChatId] || [];
        if (existing.some((m) => m.id === enrichedMsg.id)) {
          return prev;
        }
        return {
          ...prev,
          [incomingChatId]: [...existing, enrichedMsg],
        };
      });

      setChats((prev) => {
        const chatExists = prev.some((c) => c.id === incomingChatId);
        if (!chatExists) {
          refreshChats(true);
          const isMsgGroup = incoming.isGroup ?? incoming.is_group ?? targetChat?.isGroup ?? false;
          const optimisticChat: Chat = {
            id: incomingChatId,
            name: isMsgGroup
              ? (incoming.chatName || incoming.chat_name || targetChat?.name || 'Групповой чат')
              : (enrichedMsg.senderUsername || 'Собеседник'),
            isGroup: isMsgGroup,
            createdAt: incoming.createdAt || incoming.created_at || new Date().toISOString(),
            lastMessage: enrichedMsg,
            unreadCount: isCurrentChat ? 0 : 1,
            members: targetChat?.members || [],
          };
          return [optimisticChat, ...prev];
        }

        return prev.map((c) =>
          c.id === incomingChatId
            ? {
                ...c,
                lastMessage: enrichedMsg,
                unreadCount: isCurrentChat ? 0 : (c.unreadCount || 0) + 1,
              }
            : c
        );
      });

      if (!enrichedMsg.isOutgoing) {
        const isMuted = mutedChatIdsRef.current.has(incomingChatId);
        if (!isMuted) {
          playNotificationSound();
          if (typeof document !== 'undefined' && document.hidden) {
            unreadTabCountRef.current += 1;
            const count = unreadTabCountRef.current;
            document.title = `(${count}) Новое сообщение • Messenger`;
            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              try {
                const title = targetChat?.isGroup
                  ? `${enrichedMsg.senderUsername || 'Участник'} в «${targetChat.name || 'группе'}»`
                  : (enrichedMsg.senderUsername || 'Новое сообщение');
                new Notification(title, {
                  body: enrichedMsg.content || 'Новое сообщение',
                  icon: '/logo.png',
                });
              } catch {}
            }
          }
        }
        if (isCurrentChat) {
          wsClient.send('chat.read', { chatId: incomingChatId, messageId: enrichedMsg.id });
          api.markChatAsRead(incomingChatId, enrichedMsg.id).catch(() => {});
        }
      }
    };

    const unsubMsg = wsClient.on<Message>('message', handleIncomingMessage);
    const unsubNewMsg = wsClient.on<Message>('chat.new_message', handleIncomingMessage);

    const handleChatCreated = (createdChat: any) => {
      if (!createdChat || (!createdChat.id && !createdChat.chatId)) return;
      const isGroup = createdChat.isGroup ?? createdChat.is_group ?? false;
      if (!isGroup) return;

      const chatId = createdChat.id || createdChat.chatId || createdChat.chat_id;
      if (!chatId || !mutedChatIdsRef.current.has(chatId)) {
        playNotificationSound();
      }
      refreshChats(true);
    };
    const unsubChatCreated = wsClient.on('chat.created', handleChatCreated);

    const handleMembersUpdated = (payload: any) => {
      if (!payload || (!payload.chatId && !payload.chat_id)) return;
      const cId = payload.chatId || payload.chat_id;
      if (payload.members) {
        setChats((prev) =>
          prev.map((c) => (c.id === cId ? { ...c, members: payload.members } : c))
        );
      }
      refreshChats(true);
    };
    const unsubMembersUpdated = wsClient.on('chat.members_updated', handleMembersUpdated);

    const handleKeysSynced = async (payload: any) => {
      const targetChatId = payload?.chatId || payload?.chat_id;
      if (!targetChatId || !userRef.current) return;

      try {
        const rawMsgs = await api.getMessages(targetChatId, MESSAGES_PAGE_SIZE);
        const targetChat = chatsRef.current.find((c) => c.id === targetChatId);
        const processed = await decryptMessageBatch(
          rawMsgs,
          targetChatId,
          targetChat?.members,
          targetChatId === activeChatIdRef.current
        );
        setMessagesMap((prev) => ({
          ...prev,
          [targetChatId]: processed,
        }));

        const latestMsg = processed.length > 0 ? processed[processed.length - 1] : undefined;
        if (latestMsg) {
          setChats((prev) =>
            prev.map((c) => (c.id === targetChatId ? { ...c, lastMessage: latestMsg } : c))
          );
        }
      } catch (err) {
        log.warn('Failed to reload messages on chat.keys_synced:', err);
      }
    };
    const unsubKeysSynced = wsClient.on('chat.keys_synced', handleKeysSynced);

    const handleMessageAck = (ack: any) => {
      const ackChatId = ack?.chatId || ack?.chat_id;
      if (!ackChatId) return;

      const matchIds = [ack.clientMsgId, ack.messageId].filter(Boolean) as string[];
      if (matchIds.length === 0) return;

      setMessagesMap((prev) => {
        const list = prev[ackChatId];
        if (!list) return prev;
        return {
          ...prev,
          [ackChatId]: list.map((m) =>
            matchIds.includes(m.id)
              ? {
                  ...m,
                  id: ack.messageId || m.id,
                  status: m.status === 'read' ? 'read' : 'delivered',
                }
              : m
          ),
        };
      });

      updateChatLastMessage(ackChatId, matchIds, (lastMsg) => ({
        ...lastMsg,
        id: ack.messageId || lastMsg.id,
        status: lastMsg.status === 'read' ? 'read' : 'delivered',
      }));
    };
    const unsubAck1 = wsClient.on('message_ack', handleMessageAck);
    const unsubAck2 = wsClient.on('chat.message_ack', handleMessageAck);

    const handleReadReceipt = (readPayload: any) => {
      if (!readPayload) return;
      const chatId = readPayload.chatId || readPayload.chat_id;
      const messageId = readPayload.messageId || readPayload.message_id;
      if (!chatId) return;

      setMessagesMap((prev) => {
        const list = prev[chatId];
        if (!list) return prev;
        return {
          ...prev,
          [chatId]: list.map((m) =>
            m.isOutgoing && (!messageId || m.id === messageId)
              ? { ...m, isRead: true, status: 'read' }
              : m
          ),
        };
      });

      setChats((prev) =>
        prev.map((c) => {
          if (c.id === chatId && c.lastMessage && c.lastMessage.isOutgoing) {
            if (!messageId || c.lastMessage.id === messageId) {
              return {
                ...c,
                lastMessage: {
                  ...c.lastMessage,
                  isRead: true,
                  status: 'read',
                },
              };
            }
          }
          return c;
        })
      );
    };

    const unsubRead1 = wsClient.on('chat.message_read', handleReadReceipt);
    const unsubRead2 = wsClient.on('read', handleReadReceipt);

    const handleWsError = (errPayload: any) => {
      wsLog.warn('Server error packet:', errPayload);
    };
    const unsubErr = wsClient.on('error', handleWsError);

    const unsubConnChange = wsClient.onConnectionChange((connected) => {
      if (!connected) return;
      refreshChats(true);
      const currentActiveId = activeChatIdRef.current;
      if (currentActiveId) {
        api.getMessages(currentActiveId, MESSAGES_PAGE_SIZE)
          .then(async (rawMsgs) => {
            if (!userRef.current || activeChatIdRef.current !== currentActiveId) return;
            const targetChat = chatsRef.current.find((c) => c.id === currentActiveId);
            const processed = await decryptMessageBatch(rawMsgs, currentActiveId, targetChat?.members, true);
            setMessagesMap((prev) => ({
              ...prev,
              [currentActiveId]: processed,
            }));
          })
          .catch(() => {});
      }
    });

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        unreadTabCountRef.current = 0;
        document.title = 'Messenger';
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      unsubMsg();
      unsubNewMsg();
      unsubChatCreated();
      unsubMembersUpdated();
      unsubAck1();
      unsubAck2();
      unsubRead1();
      unsubRead2();
      unsubKeysSynced();
      unsubErr();
      unsubConnChange();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, decryptMessageContent, decryptMessageBatch, refreshChats]);

  const updateMessageStatus = useCallback(
    (targetChatId: string, clientMsgId: string, status: Message['status'], persistedId?: string) => {
      setMessagesMap((prev) => {
        const list = prev[targetChatId] || [];
        return {
          ...prev,
          [targetChatId]: list.map((m) =>
            m.id === clientMsgId
              ? { ...m, id: persistedId || m.id, status }
              : m
          ),
        };
      });

      setChats((prev) =>
        prev.map((c) => {
          if (c.id === targetChatId && c.lastMessage && c.lastMessage.id === clientMsgId) {
            return {
              ...c,
              lastMessage: {
                ...c.lastMessage,
                id: persistedId || c.lastMessage.id,
                status,
              },
            };
          }
          return c;
        })
      );
    },
    []
  );

  const sendViaHttpFallback = useCallback(
    async (targetChatId: string, clientMsgId: string, networkPayload: string) => {
      try {
        const persisted = await api.sendMessage(targetChatId, networkPayload);
        updateMessageStatus(targetChatId, clientMsgId, 'sent', persisted.id);
      } catch (err) {
        log.error('Failed to send message via HTTP fallback:', err);
        updateMessageStatus(targetChatId, clientMsgId, 'failed');
      }
    },
    [updateMessageStatus]
  );

  const dispatchEncryptedMessage = useCallback(
    async (targetChatId: string, clientMsgId: string, plaintext: string, currentChat: Chat | undefined) => {
      if (!user) return;
      if (!currentChat) {
        updateMessageStatus(targetChatId, clientMsgId, 'failed');
        return;
      }

      let networkPayload: string;
      try {
        networkPayload = await encryptMessageContent(plaintext, currentChat);
      } catch (encErr) {
        cryptoLog.error('E2EE encryption failed:', encErr);
        updateMessageStatus(targetChatId, clientMsgId, 'failed');
        return;
      }

      setMessagesMap((prev) => ({
        ...prev,
        [targetChatId]: (prev[targetChatId] || []).map((m) =>
          m.id === clientMsgId ? { ...m, encryptedContent: networkPayload } : m
        ),
      }));

      if (wsClient.isReady()) {
        wsClient.send('message', {
          chatId: targetChatId,
          content: networkPayload,
          clientMsgId,
          senderUsername: user.username,
        });

        window.setTimeout(() => {
          const list = messagesMapRef.current[targetChatId] || [];
          const pending = list.find((m) => m.id === clientMsgId && m.status === 'sending');
          if (pending) {
            sendViaHttpFallback(targetChatId, clientMsgId, networkPayload);
          }
        }, 4000);
      } else {
        await sendViaHttpFallback(targetChatId, clientMsgId, networkPayload);
      }
    },
    [user, encryptMessageContent, updateMessageStatus, sendViaHttpFallback]
  );

  const sendMessage = useCallback(
    async (content: string) => {
      if (!activeChatId || !user || !content.trim()) return;

      const targetChatId = activeChatId;
      const trimmedContent = content.trim();
      const clientMsgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const currentChat = chatsRef.current.find((c) => c.id === targetChatId);

      const optimisticMessage: Message = {
        id: clientMsgId,
        chatId: targetChatId,
        senderId: user.id,
        senderUsername: user.username,
        content: trimmedContent,
        createdAt: new Date().toISOString(),
        isRead: false,
        status: 'sending',
        isOutgoing: true,
      };

      setMessagesMap((prev) => ({
        ...prev,
        [targetChatId]: [...(prev[targetChatId] || []), optimisticMessage],
      }));

      setChats((prev) =>
        prev.map((c) =>
          c.id === targetChatId ? { ...c, lastMessage: optimisticMessage } : c
        )
      );

      await dispatchEncryptedMessage(targetChatId, clientMsgId, trimmedContent, currentChat);
    },
    [activeChatId, user, dispatchEncryptedMessage]
  );

  const retryMessage = useCallback(
    async (messageId: string) => {
      if (!activeChatId || !user) return;

      const targetChatId = activeChatId;
      const chatMsgs = messagesMapRef.current[targetChatId] || [];
      const targetMsg = chatMsgs.find((m) => m.id === messageId);
      if (!targetMsg) return;

      const currentChat = chatsRef.current.find((c) => c.id === targetChatId);
      updateMessageStatus(targetChatId, messageId, 'sending');

      await dispatchEncryptedMessage(targetChatId, messageId, targetMsg.content, currentChat);
    },
    [activeChatId, user, updateMessageStatus, dispatchEncryptedMessage]
  );

  const createDirectChat = useCallback(
    async (targetUser: User): Promise<Chat> => {
      if (!user) throw new Error('Not authenticated');

      const existing = chatsRef.current.find(
        (c) =>
          !c.isGroup &&
          (c.members || []).some((m) => m.id === targetUser.id || m.username === targetUser.username)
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
      const fullChat: Chat = {
        ...newChat,
        isGroup: false,
        name: newChat.name || targetUser.username,
        members: (newChat.members && newChat.members.length > 0)
          ? newChat.members
          : [user, targetUser],
        unreadCount: newChat.unreadCount ?? 0,
      };

      setChats((prev) => {
        const withoutNew = prev.filter((c) => c.id !== fullChat.id);
        return [fullChat, ...withoutNew];
      });
      setActiveChatId(fullChat.id);
      return fullChat;
    },
    [user]
  );

  const createGroupChat = useCallback(
    async (name: string, memberIds: string[]): Promise<Chat> => {
      if (!user) throw new Error('Not authenticated');

      const payload: CreateChatPayload = {
        isGroup: true,
        name,
        memberIds,
      };

      const newChat = await api.createChat(payload);
      const fullChat: Chat = {
        ...newChat,
        isGroup: true,
        name: newChat.name || name,
        members: (newChat.members && newChat.members.length > 0)
          ? newChat.members
          : [user],
        unreadCount: newChat.unreadCount ?? 0,
      };

      setChats((prev) => {
        const withoutNew = prev.filter((c) => c.id !== fullChat.id);
        return [fullChat, ...withoutNew];
      });
      setActiveChatId(fullChat.id);
      return fullChat;
    },
    [user]
  );

  const addChatMembers = useCallback(
    async (chatId: string, userIds: string[]): Promise<void> => {
      const updatedChat = await api.addChatMembers(chatId, userIds);
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId ? { ...c, members: updatedChat.members || c.members } : c
        )
      );
      await refreshChats(true);

      // Client-side E2EE Key Re-wrapping across full chat history
      if (user?.id && keysData?.privateKeyPem && userIds.length > 0) {
        try {
          const newMembers = (updatedChat.members || []).filter(
            (m) => userIds.includes(m.id) && m.publicKey
          );
          if (newMembers.length > 0) {
            const msgMapById = new Map<string, Message>();
            let beforeCursor: string | undefined;
            for (let page = 0; page < 50; page++) {
              const batch = await api.getMessages(chatId, 100, beforeCursor);
              if (batch.length === 0) break;
              batch.forEach((m) => msgMapById.set(m.id, m));
              if (batch.length < 100) break;
              beforeCursor = batch[0].createdAt;
            }
            (messagesMapRef.current[chatId] || []).forEach((m) => {
              if (!msgMapById.has(m.id)) msgMapById.set(m.id, m);
            });
            const msgsToSync = Array.from(msgMapById.values());

            const privKey = await CryptoService.importPrivateKeyPem(keysData.privateKeyPem);
            const importedMemberKeys: { userId: string; cryptoKey: CryptoKey }[] = [];
            for (const member of newMembers) {
              if (!member.publicKey) continue;
              try {
                const pubKey = await CryptoService.importPublicKeyPem(member.publicKey);
                importedMemberKeys.push({ userId: member.id, cryptoKey: pubKey });
              } catch (pubErr) {
                cryptoLog.warn(`Failed to import public key for member ${member.id}:`, pubErr);
              }
            }

            if (importedMemberKeys.length > 0) {
              const updates: { messageId: string; userId: string; wrappedKey: string }[] = [];

              for (const msg of msgsToSync) {
                const raw = msg.encryptedContent || msg.content;
                if (!raw || typeof raw !== 'string' || !raw.startsWith('{')) continue;

                let payload: EncryptedPayload;
                try {
                  payload = JSON.parse(raw);
                } catch {
                  continue;
                }

                if (!payload || !payload.recipientKeys) continue;
                const myWrappedKey =
                  payload.recipientKeys[user.id] ||
                  Object.entries(payload.recipientKeys).find(
                    ([k]) => k.toLowerCase() === user.id.toLowerCase()
                  )?.[1];
                if (!myWrappedKey) continue;

                try {
                  const unwrappedAes = await CryptoService.decryptSessionKeyWithRsa(myWrappedKey, privKey);
                  for (const target of importedMemberKeys) {
                    const alreadyHasKey =
                      payload.recipientKeys[target.userId] ||
                      Object.keys(payload.recipientKeys).some(
                        (k) => k.toLowerCase() === target.userId.toLowerCase()
                      );
                    if (!alreadyHasKey) {
                      const newWrappedKey = await CryptoService.encryptSessionKeyWithRsa(unwrappedAes, target.cryptoKey);
                      updates.push({
                        messageId: msg.id,
                        userId: target.userId,
                        wrappedKey: newWrappedKey,
                      });
                    }
                  }
                } catch (unwrapErr) {
                  cryptoLog.warn(`Failed to re-wrap key for message ${msg.id}:`, unwrapErr);
                }
              }

              if (updates.length > 0) {
                await api.syncMessageRecipientKeys(chatId, updates);
                setMessagesMap((prev) => {
                  const list = prev[chatId] || [];
                  const updatedList = list.map((m) => {
                    const matchUpdates = updates.filter((u) => u.messageId === m.id);
                    if (matchUpdates.length === 0) return m;
                    try {
                      const p = JSON.parse(m.encryptedContent || m.content);
                      p.recipientKeys = p.recipientKeys || {};
                      matchUpdates.forEach((u) => {
                        p.recipientKeys[u.userId] = u.wrappedKey;
                      });
                      return {
                        ...m,
                        encryptedContent: JSON.stringify(p),
                      };
                    } catch {
                      return m;
                    }
                  });
                  return { ...prev, [chatId]: updatedList };
                });
              }
            }
          }
        } catch (syncErr) {
          cryptoLog.warn('Background E2EE key sync encountered an error:', syncErr);
        }
      }
    },
    [user?.id, keysData?.privateKeyPem, refreshChats]
  );

  const selectChat = useCallback((chatId: string | null) => {
    setActiveChatId(chatId);
  }, []);

  const filteredChats = useMemo(() => {
    const visibleChats = chats.filter((c) => {
      if (c.isGroup) return true;
      return Boolean(c.lastMessage && (c.lastMessage.content || c.lastMessage.encryptedContent));
    });

    if (!searchQuery.trim()) return visibleChats;
    const q = searchQuery.toLowerCase().trim();
    return visibleChats.filter((c) => {
      const chatName = c.isGroup
        ? c.name?.toLowerCase() || ''
        : (c.members || []).find((m) => m.id !== user?.id)?.username?.toLowerCase() || '';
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

  const hasMoreMessages = activeChatId ? Boolean(hasMoreMap[activeChatId]) : false;

  return (
    <ChatContext.Provider
      value={{
        chats,
        activeChatId,
        activeChat,
        messages: currentChatMessages,
        isLoadingChats,
        isLoadingMessages,
        isLoadingOlderMessages,
        hasMoreMessages,
        searchQuery,
        setSearchQuery,
        filteredChats,
        selectChat,
        loadOlderMessages,
        sendMessage,
        retryMessage,
        createDirectChat,
        createGroupChat,
        addChatMembers,
        refreshChats,
        isChatMuted,
        toggleChatNotifications,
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
