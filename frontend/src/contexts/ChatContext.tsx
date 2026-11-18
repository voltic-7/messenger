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
  selectChat: (chatId: string | null) => void;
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

// Web Audio API subtle notification sound (zero external asset dependency)
function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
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
  const [isLoadingChats, setIsLoadingChats] = useState<boolean>(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Persistent muted chats set loaded from localStorage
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
      if (stored) {
        setMutedChatIds(new Set(JSON.parse(stored)));
      } else {
        setMutedChatIds(new Set());
      }
    } catch {
      setMutedChatIds(new Set());
    }
  }, [user?.id]);

  const mutedChatIdsRef = useRef<Set<string>>(mutedChatIds);
  mutedChatIdsRef.current = mutedChatIds;

  const isChatMuted = useCallback(
    (chatId: string) => {
      return mutedChatIds.has(chatId);
    },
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

  // Persistent refs to avoid stale closures in WebSocket event listeners
  const chatsRef = useRef<Chat[]>(chats);
  chatsRef.current = chats;
  const activeChatIdRef = useRef<string | null>(activeChatId);
  activeChatIdRef.current = activeChatId;
  const userRef = useRef<User | null>(user);
  userRef.current = user;

  /**
   * Encrypt message content for network transport:
   * - 1-on-1 direct chat: Hybrid RSA-OAEP + AES-GCM (wraps ephemeral AES key with recipient's and sender's RSA keys)
   * - Saved Messages & Group chats: AES-GCM session key
   */
  const encryptMessageContent = useCallback(
    async (plaintext: string, targetChat: Chat): Promise<string> => {
      try {
        if (!targetChat.isGroup) {
          const members = targetChat.members || [];
          const otherMember = members.find((m) => m.id !== user?.id) || members[0];
          let recipientPubKeyPem = otherMember?.publicKey || null;

          if (!recipientPubKeyPem && otherMember?.id) {
            recipientPubKeyPem = await api.getUserPublicKey(otherMember.id);
          }

          if (recipientPubKeyPem) {
            const ephemeralAes = await CryptoService.generateAesKey();
            const aesSerialized = await CryptoService.encryptAesGcm(
              ephemeralAes,
              plaintext,
              keysData?.keyFingerprint
            );
            const aesPayload: EncryptedPayload = JSON.parse(aesSerialized);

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
        }

        if (targetChat.isGroup) {
          const ephemeralAes = await CryptoService.generateAesKey();
          const aesSerialized = await CryptoService.encryptAesGcm(
            ephemeralAes,
            plaintext,
            keysData?.keyFingerprint
          );
          const aesPayload: EncryptedPayload = JSON.parse(aesSerialized);
          const recipientKeys: Record<string, string> = {};

          for (const member of (targetChat.members || [])) {
            let pubKeyPem: string | null | undefined = member.publicKey;
            if (!pubKeyPem && member.id) {
              pubKeyPem = await api.getUserPublicKey(member.id);
            }
            if (pubKeyPem) {
              try {
                const memberPubKey = await CryptoService.importPublicKeyPem(pubKeyPem);
                recipientKeys[member.id] = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, memberPubKey);
              } catch (e) {
                console.warn(`Failed to wrap AES key for member ${member.id}:`, e);
              }
            }
          }

          if (user?.id && keysData?.publicKeyPem && !recipientKeys[user.id]) {
            try {
              const senderPubKey = await CryptoService.importPublicKeyPem(keysData.publicKeyPem);
              recipientKeys[user.id] = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, senderPubKey);
            } catch (e) {
              console.warn('Failed to wrap AES key for sender:', e);
            }
          }

          const fullPayload: EncryptedPayload = {
            ...aesPayload,
            recipientKeys,
          };
          return JSON.stringify(fullPayload);
        }

        if (sessionAesKey) {
          return await CryptoService.encryptAesGcm(sessionAesKey, plaintext, keysData?.keyFingerprint);
        }

        return plaintext;
      } catch (err) {
        console.warn('E2EE encryption fallback to plaintext:', err);
        return plaintext;
      }
    },
    [user?.id, keysData, sessionAesKey]
  );

  /**
   * Asynchronously decrypt incoming message payload using RSA Private Key or Session AES Key.
   * If message is already plain text or fallback, returns it unchanged.
   */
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
            console.warn('Group RSA unwrapping failed:', rsaErr);
          }
        }
        // If recipientKeys is present but doesn't include current user, message was sent prior to user joining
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
          console.warn('RSA unwrapping attempt failed:', rsaErr);
        }
      }

      if (sessionAesKey) {
        try {
          return await CryptoService.decryptAesGcm(sessionAesKey, rawContent);
        } catch {
          // Continue to raw return
        }
      }

      return rawContent.length > 60 && rawContent.includes('ciphertext')
        ? '[Зашифрованное E2EE сообщение]'
        : rawContent;
    },
    [user?.id, keysData?.privateKeyPem, sessionAesKey]
  );

  // Load chats on authentication with decrypted lastMessage previews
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
      console.error('Failed to load chats:', err);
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
    }
  }, [user, keysData?.privateKeyPem, refreshChats]);

  // Load and decrypt messages when active chat changes
  useEffect(() => {
    let isCurrent = true;

    async function loadChatMessages() {
      if (!activeChatId || !user) return;
      setIsLoadingMessages(true);
      try {
        const rawMsgs = await api.getMessages(activeChatId);
        const hasUnread = rawMsgs.some((m) => {
          const sId = m.senderId || (m as any).sender_id || (m as any).from_user_id;
          const isOut = Boolean((user.id && sId === user.id) || m.isOutgoing);
          return !isOut && !m.isRead && !(m as any).is_read;
        });

        const currentChat = chats.find((c) => c.id === activeChatId) || activeChat;
        const processed = await Promise.all(
          rawMsgs.map(async (m) => {
            const rawContent = m.encryptedContent || m.content || '';
            const decryptedContent = await decryptMessageContent(rawContent);
            return enrichMessage(
              m,
              decryptedContent,
              rawContent,
              user.id,
              user.username,
              currentChat?.members,
              true
            );
          })
        );

        if (isCurrent) {
          setMessagesMap((prev) => ({
            ...prev,
            [activeChatId]: processed,
          }));

          const latestMsg = processed.length > 0 ? processed[processed.length - 1] : undefined;

          // Reset unread count for active chat and synchronize lastMessage with decrypted latest message
          setChats((prev) =>
            prev.map((c) => {
              if (c.id === activeChatId) {
                return {
                  ...c,
                  unreadCount: 0,
                  ...(latestMsg ? { lastMessage: latestMsg } : {}),
                };
              }
              return c;
            })
          );

          // Mark incoming unread messages as read
          if (hasUnread) {
            wsClient.send('chat.read', { chatId: activeChatId, chat_id: activeChatId });
            api.markChatAsRead(activeChatId).catch(() => {});
          }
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
  }, [activeChatId, user, decryptMessageContent]);

  // WebSocket event subscriptions with real-time E2EE decryption
  useEffect(() => {
    if (!user) return;

    const handleIncomingMessage = async (incoming: any) => {
      const incomingChatId = incoming.chatId || incoming.chat_id;
      if (!incomingChatId) return;

      const currentActiveId = activeChatIdRef.current;
      const isCurrentChat = incomingChatId === currentActiveId;
      const currentChats = chatsRef.current;
      const currentUser = userRef.current;
      if (!currentUser) return;

      const targetChat = currentChats.find((c) => c.id === incomingChatId) || (isCurrentChat ? activeChat : null);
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

      // Update last message in chat list and unread count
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

        return prev.map((c) => {
          if (c.id === incomingChatId) {
            return {
              ...c,
              lastMessage: enrichedMsg,
              unreadCount: isCurrentChat ? 0 : (c.unreadCount || 0) + 1,
            };
          }
          return c;
        });
      });

      if (!enrichedMsg.isOutgoing) {
        const isMuted = mutedChatIdsRef.current.has(incomingChatId);
        if (!isMuted) {
          playNotificationSound();
          if (typeof document !== 'undefined' && document.hidden) {
            document.title = '(1) Новое сообщение • Messenger';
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
                  icon: '/favicon.ico',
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
      // Direct (1-on-1) chats are silent and hidden until the first message is actually sent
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
          prev.map((c) =>
            c.id === cId ? { ...c, members: payload.members } : c
          )
        );
      }
      refreshChats(true);
    };
    const unsubMembersUpdated = wsClient.on('chat.members_updated', handleMembersUpdated);

    const handleKeysSynced = async (payload: any) => {
      const targetChatId = payload?.chatId || payload?.chat_id;
      if (!targetChatId) return;
      const currentUser = userRef.current;
      if (!currentUser) return;

      try {
        const rawMsgs = await api.getMessages(targetChatId);
        const currentChats = chatsRef.current;
        const currentActiveId = activeChatIdRef.current;
        const targetChat = currentChats.find((c) => c.id === targetChatId) || (currentActiveId === targetChatId ? activeChat : null);
        const processed = await Promise.all(
          rawMsgs.map(async (m) => {
            const rawContent = m.encryptedContent || m.content || '';
            const decryptedContent = await decryptMessageContent(rawContent);
            return enrichMessage(
              m,
              decryptedContent,
              rawContent,
              currentUser.id,
              currentUser.username,
              targetChat?.members,
              targetChatId === currentActiveId
            );
          })
        );
        setMessagesMap((prev) => ({
          ...prev,
          [targetChatId]: processed,
        }));

        const latestMsg = processed.length > 0 ? processed[processed.length - 1] : undefined;
        if (latestMsg) {
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId ? { ...c, lastMessage: latestMsg } : c
            )
          );
        }
      } catch (err) {
        console.warn('Failed to reload messages on chat.keys_synced:', err);
      }
    };
    const unsubKeysSynced = wsClient.on('chat.keys_synced', handleKeysSynced);

    const handleMessageAck = (ack: any) => {
      if (!ack || !ack.chatId) return;
      setMessagesMap((prev) => {
        const list = prev[ack.chatId];
        if (!list) return prev;
        return {
          ...prev,
          [ack.chatId]: list.map((m) => {
            if ((ack.clientMsgId && m.id === ack.clientMsgId) || (ack.messageId && m.id === ack.messageId)) {
              return {
                ...m,
                id: ack.messageId || m.id,
                status: m.status === 'read' ? 'read' : 'delivered',
              };
            }
            return m;
          }),
        };
      });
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
          [chatId]: list.map((m) => {
            if (m.isOutgoing && (!messageId || m.id === messageId)) {
              return { ...m, isRead: true, status: 'read' };
            }
            return m;
          }),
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
      console.warn('[WebSocket Error]:', errPayload);
    };
    const unsubErr = wsClient.on('error', handleWsError);

    // Auto-sync when WebSocket reconnects
    const unsubConnChange = wsClient.onConnectionChange((connected) => {
      if (connected) {
        refreshChats(true);
        const currentActiveId = activeChatIdRef.current;
        if (currentActiveId) {
          api.getMessages(currentActiveId)
            .then(async (rawMsgs) => {
              const currentUser = userRef.current;
              if (!currentUser) return;
              const currentChats = chatsRef.current;
              const targetChat = currentChats.find((c) => c.id === currentActiveId);
              const processed = await Promise.all(
                rawMsgs.map(async (m) => {
                  const rawContent = m.encryptedContent || m.content || '';
                  const decryptedContent = await decryptMessageContent(rawContent);
                  return enrichMessage(
                    m,
                    decryptedContent,
                    rawContent,
                    currentUser.id,
                    currentUser.username,
                    targetChat?.members,
                    true
                  );
                })
              );
              setMessagesMap((prev) => ({
                ...prev,
                [currentActiveId]: processed,
              }));
            })
            .catch(() => {});
        }
      }
    });

    const handleVisibilityChange = () => {
      if (!document.hidden) {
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
  }, [user, decryptMessageContent, refreshChats]);

  const sendMessage = useCallback(
    async (content: string) => {
      if (!activeChatId || !user || !content.trim()) return;

      const trimmedContent = content.trim();
      const clientMsgId = 'msg-' + Date.now();
      const currentChat = chats.find((c) => c.id === activeChatId);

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

      setMessagesMap((prev) => ({
        ...prev,
        [activeChatId]: [...(prev[activeChatId] || []), optimisticMessage],
      }));

      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChatId ? { ...c, lastMessage: optimisticMessage } : c
        )
      );

      let networkPayload = trimmedContent;
      if (currentChat) {
        try {
          networkPayload = await encryptMessageContent(trimmedContent, currentChat);
        } catch (encErr) {
          console.warn('E2EE encryption fallback to plaintext:', encErr);
        }
      }

      setMessagesMap((prev) => ({
        ...prev,
        [activeChatId]: (prev[activeChatId] || []).map((m) =>
          m.id === clientMsgId ? { ...m, encryptedContent: networkPayload } : m
        ),
      }));

      if (wsClient.isReady()) {
        wsClient.send('message', {
          chatId: activeChatId,
          content: networkPayload,
          clientMsgId,
          senderUsername: user.username,
        });

        window.setTimeout(() => {
          setMessagesMap((prev) => {
            const list = prev[activeChatId] || [];
            const pending = list.find((m) => m.id === clientMsgId && m.status === 'sending');
            if (!pending) return prev;

            api.sendMessage(activeChatId, networkPayload)
              .then((persisted) => {
                setMessagesMap((p) => ({
                  ...p,
                  [activeChatId]: (p[activeChatId] || []).map((m) =>
                    m.id === clientMsgId ? { ...m, id: persisted.id || m.id, status: 'sent' } : m
                  ),
                }));
              })
              .catch((err) => {
                console.error('WebSocket ACK timeout and HTTP fallback failed:', err);
                setMessagesMap((p) => ({
                  ...p,
                  [activeChatId]: (p[activeChatId] || []).map((m) =>
                    m.id === clientMsgId ? { ...m, status: 'failed' } : m
                  ),
                }));
              });

            return prev;
          });
        }, 4000);
      } else {
        try {
          const persisted = await api.sendMessage(activeChatId, networkPayload);
          setMessagesMap((prev) => ({
            ...prev,
            [activeChatId]: (prev[activeChatId] || []).map((m) =>
              m.id === clientMsgId
                ? { ...m, id: persisted.id || m.id, status: 'sent' }
                : m
            ),
          }));
        } catch (err) {
          console.error('Failed to send message via API fallback:', err);
          setMessagesMap((prev) => ({
            ...prev,
            [activeChatId]: (prev[activeChatId] || []).map((m) =>
              m.id === clientMsgId ? { ...m, status: 'failed' } : m
            ),
          }));
        }
      }
    },
    [activeChatId, user, chats, encryptMessageContent]
  );

  const retryMessage = useCallback(
    async (messageId: string) => {
      if (!activeChatId || !user) return;

      const chatMsgs = messagesMap[activeChatId] || [];
      const targetMsg = chatMsgs.find((m) => m.id === messageId);
      if (!targetMsg) return;

      const currentChat = chats.find((c) => c.id === activeChatId);
      const contentToResend = targetMsg.content;

      // Update status back to 'sending'
      setMessagesMap((prev) => ({
        ...prev,
        [activeChatId]: (prev[activeChatId] || []).map((m) =>
          m.id === messageId ? { ...m, status: 'sending' } : m
        ),
      }));

      // Encrypt payload
      let networkPayload = contentToResend;
      if (currentChat) {
        try {
          networkPayload = await encryptMessageContent(contentToResend, currentChat);
        } catch (encErr) {
          console.warn('Encryption fallback on retry:', encErr);
        }
      }

      // Send via WebSocket if ready, otherwise fallback to API
      if (wsClient.isReady()) {
        wsClient.send('message', {
          chatId: activeChatId,
          content: networkPayload,
          clientMsgId: messageId,
        });

        // Safety timeout on retry
        window.setTimeout(() => {
          setMessagesMap((prev) => {
            const list = prev[activeChatId] || [];
            const pending = list.find((m) => m.id === messageId && m.status === 'sending');
            if (!pending) return prev;

            api.sendMessage(activeChatId, networkPayload)
              .then((persisted) => {
                setMessagesMap((p) => ({
                  ...p,
                  [activeChatId]: (p[activeChatId] || []).map((m) =>
                    m.id === messageId ? { ...m, id: persisted.id || m.id, status: 'sent' } : m
                  ),
                }));
              })
              .catch((err) => {
                console.error('Retry ACK timeout fallback failed:', err);
                setMessagesMap((p) => ({
                  ...p,
                  [activeChatId]: (p[activeChatId] || []).map((m) =>
                    m.id === messageId ? { ...m, status: 'failed' } : m
                  ),
                }));
              });

            return prev;
          });
        }, 4000);
      } else {
        try {
          const persisted = await api.sendMessage(activeChatId, networkPayload);
          setMessagesMap((prev) => ({
            ...prev,
            [activeChatId]: (prev[activeChatId] || []).map((m) =>
              m.id === messageId ? { ...m, id: persisted.id || m.id, status: 'sent' } : m
            ),
          }));
        } catch (err) {
          console.error('Failed to retry message via API fallback:', err);
          setMessagesMap((prev) => ({
            ...prev,
            [activeChatId]: (prev[activeChatId] || []).map((m) =>
              m.id === messageId ? { ...m, status: 'failed' } : m
            ),
          }));
        }
      }
    },
    [activeChatId, user, messagesMap, chats, encryptMessageContent]
  );

  const createDirectChat = useCallback(
    async (targetUser: User): Promise<Chat> => {
      if (!user) throw new Error('Not authenticated');

      const existing = chats.find(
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
    [user, chats]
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
      await refreshChats();

      // Client-side E2EE Key Re-wrapping: share past history keys with new members
      if (user?.id && keysData?.privateKeyPem && userIds.length > 0) {
        try {
          const newMembers = (updatedChat.members || []).filter(
            (m) => userIds.includes(m.id) && m.publicKey
          );
          if (newMembers.length > 0) {
            const serverMsgs = await api.getMessages(chatId, 100);
            const currentMsgs = messagesMap[chatId] || [];
            const msgMapById = new Map<string, Message>();
            serverMsgs.forEach((m) => msgMapById.set(m.id, m));
            currentMsgs.forEach((m) => {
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
                console.warn(`Failed to import public key for member ${member.id}:`, pubErr);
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
                  console.warn(`Failed to re-wrap key for message ${msg.id}:`, unwrapErr);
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
          console.warn('Background E2EE key sync encountered an error:', syncErr);
        }
      }
    },
    [user?.id, keysData?.privateKeyPem, messagesMap, refreshChats]
  );

  const selectChat = useCallback((chatId: string | null) => {
    setActiveChatId(chatId);
  }, []);

  // Filter chats by search query and hide empty direct chats until first message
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
        selectChat,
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
