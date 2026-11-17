import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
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
  openSavedMessages: () => void;
  sendMessage: (content: string) => Promise<void>;
  retryMessage: (messageId: string) => Promise<void>;
  createDirectChat: (user: User) => Promise<Chat>;
  createGroupChat: (name: string, memberIds: string[]) => Promise<Chat>;
  refreshChats: () => Promise<void>;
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

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, keysData, sessionAesKey } = useAuth();
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messagesMap, setMessagesMap] = useState<Record<string, Message[]>>({});
  const [isLoadingChats, setIsLoadingChats] = useState<boolean>(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // ==================== E2EE ENCRYPT & DECRYPT HELPERS ====================

  /**
   * Encrypt message content for network transport:
   * - 1-on-1 direct chat: Hybrid RSA-OAEP + AES-GCM (wraps ephemeral AES key with recipient's and sender's RSA keys)
   * - Saved Messages & Group chats: AES-GCM session key
   */
  const encryptMessageContent = useCallback(
    async (plaintext: string, targetChat: Chat): Promise<string> => {
      try {
        const isSaved = targetChat.id === 'saved-messages' || targetChat.isSavedMessages;

        // 1. Direct 1-on-1 Chat Hybrid Encryption
        if (!targetChat.isGroup && !isSaved) {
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

        if (targetChat.isGroup && !isSaved) {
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

        // 2. Saved Messages / Group Chats / Fallback Symmetric Encryption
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

      if (payload.recipientKeys && user?.id && keysData?.privateKeyPem) {
        const myWrappedKey = payload.recipientKeys[user.id];
        if (myWrappedKey) {
          try {
            const privKey = await CryptoService.importPrivateKeyPem(keysData.privateKeyPem);
            const unwrappedAes = await CryptoService.decryptSessionKeyWithRsa(myWrappedKey, privKey);
            return await CryptoService.decryptAesGcm(unwrappedAes, rawContent);
          } catch (rsaErr) {
            console.warn('Group RSA unwrapping failed:', rsaErr);
          }
        }
      }

      // 1. If hybrid payload with wrappedKey / senderWrappedKey and user has privateKey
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

      // 2. Fallback to session AES key
      if (sessionAesKey) {
        try {
          return await CryptoService.decryptAesGcm(sessionAesKey, rawContent);
        } catch {
          // Continue to raw return
        }
      }

      // Return raw or protected label if decryption is impossible
      return rawContent.length > 60 && rawContent.includes('ciphertext')
        ? '[Зашифрованное E2EE сообщение]'
        : rawContent;
    },
    [user?.id, keysData?.privateKeyPem, sessionAesKey]
  );

  // ==================== CHAT INITIALIZATION & HELPERS ====================

  const ensureSavedMessagesChat = useCallback((currentUser: User, chatList: Chat[]): Chat[] => {
    if (chatList.some((c) => c.id === 'saved-messages' || c.isSavedMessages)) {
      return chatList;
    }
    const savedChat: Chat = {
      id: 'saved-messages',
      isGroup: false,
      name: 'Избранное',
      isSavedMessages: true,
      createdAt: new Date().toISOString(),
      members: [currentUser],
      unreadCount: 0,
      lastMessage: {
        id: 'm-saved-init',
        chatId: 'saved-messages',
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        content: 'Сохранённые сообщения, важные ссылки и заметки 📌',
        createdAt: new Date().toISOString(),
        isRead: true,
        status: 'read',
        isOutgoing: true,
      },
    };
    return [savedChat, ...chatList];
  }, []);

  // Load chats on authentication with decrypted lastMessage previews
  const refreshChats = useCallback(async () => {
    if (!user) return;
    setIsLoadingChats(true);
    try {
      const fetchedChats = await api.getChats();
      const decryptedChats = await Promise.all(
        fetchedChats.map(async (c) => {
          if (c.lastMessage?.content) {
            const dec = await decryptMessageContent(c.lastMessage.content);
            return {
              ...c,
              lastMessage: {
                ...c.lastMessage,
                content: dec,
              },
            };
          }
          return c;
        })
      );
      setChats(ensureSavedMessagesChat(user, decryptedChats));
    } catch (err) {
      console.error('Failed to load chats:', err);
      setChats(ensureSavedMessagesChat(user, []));
    } finally {
      setIsLoadingChats(false);
    }
  }, [user, decryptMessageContent, ensureSavedMessagesChat]);

  useEffect(() => {
    if (user) {
      refreshChats();
    } else {
      setChats([]);
      setActiveChatId(null);
      setMessagesMap({});
    }
  }, [user, refreshChats]);

  // Load and decrypt messages when active chat changes
  useEffect(() => {
    let isCurrent = true;

    async function loadChatMessages() {
      if (!activeChatId || !user) return;
      setIsLoadingMessages(true);
      try {
        const rawMsgs = await api.getMessages(activeChatId);
        const processed = await Promise.all(
          rawMsgs.map(async (m) => {
            const rawContent = m.content || m.encryptedContent || '';
            const decryptedContent = await decryptMessageContent(rawContent);
            return {
              ...m,
              content: decryptedContent,
              encryptedContent: rawContent,
              isOutgoing: m.senderId === user.id || m.senderUsername === user.username,
            };
          })
        );

        if (isCurrent) {
          setMessagesMap((prev) => ({
            ...prev,
            [activeChatId]: processed,
          }));

          // Reset unread count for active chat
          setChats((prev) =>
            prev.map((c) => (c.id === activeChatId ? { ...c, unreadCount: 0 } : c))
          );

          // Mark incoming unread messages as read
          const hasUnread = processed.some((m) => !m.isOutgoing && !m.isRead);
          if (hasUnread) {
            wsClient.send('chat.read' as any, { chatId: activeChatId, chat_id: activeChatId });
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
      const isOutgoing = incoming.senderId === user.id || incoming.senderUsername === user.username;
      const rawContent = incoming.content || incoming.encryptedContent || '';
      const decryptedContent = await decryptMessageContent(rawContent);
      const isCurrentChat = incoming.chatId === activeChatId;

      const enrichedMsg: Message = {
        ...incoming,
        content: decryptedContent,
        encryptedContent: rawContent,
        isOutgoing,
        isRead: isCurrentChat || incoming.isRead || false,
        status: (isCurrentChat || incoming.isRead) ? 'read' : (isOutgoing ? 'sent' : 'delivered'),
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
      setChats((prev) => {
        const chatExists = prev.some((c) => c.id === incoming.chatId);
        if (!chatExists) {
          refreshChats();
          return prev;
        }

        return prev.map((c) => {
          if (c.id === incoming.chatId) {
            return {
              ...c,
              lastMessage: enrichedMsg,
              unreadCount: isCurrentChat ? 0 : (c.unreadCount || 0) + 1,
            };
          }
          return c;
        });
      });

      if (!isOutgoing && isCurrentChat) {
        playNotificationSound();
        wsClient.send('chat.read' as any, { chatId: incoming.chatId, messageId: incoming.id });
        api.markChatAsRead(incoming.chatId, incoming.id).catch(() => {});
      }
    };

    const unsubMsg = wsClient.on<Message>('message', handleIncomingMessage);
    const unsubNewMsg = wsClient.on<Message>('chat.new_message' as any, handleIncomingMessage);

    const handleChatCreated = (createdChat: any) => {
      if (!createdChat || !createdChat.id) return;
      refreshChats();
    };
    const unsubChatCreated = wsClient.on('chat.created' as any, handleChatCreated);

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
    const unsubAck2 = wsClient.on('chat.message_ack' as any, handleMessageAck);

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
            if (!messageId || m.id === messageId || m.isOutgoing) {
              return { ...m, isRead: true, status: 'read' };
            }
            return m;
          }),
        };
      });

      setChats((prev) =>
        prev.map((c) => {
          if (c.id === chatId && c.lastMessage && c.lastMessage.isOutgoing) {
            return {
              ...c,
              lastMessage: {
                ...c.lastMessage,
                isRead: true,
                status: 'read',
              },
            };
          }
          return c;
        })
      );
    };

    const unsubRead1 = wsClient.on('chat.message_read' as any, handleReadReceipt);
    const unsubRead2 = wsClient.on('read', handleReadReceipt);

    const handleWsError = (errPayload: any) => {
      console.warn('[WebSocket Error]:', errPayload);
    };
    const unsubErr = wsClient.on('error', handleWsError);

    return () => {
      unsubMsg();
      unsubNewMsg();
      unsubChatCreated();
      unsubAck1();
      unsubAck2();
      unsubRead1();
      unsubRead2();
      unsubErr();
    };
  }, [user, activeChatId, decryptMessageContent, refreshChats]);

  // ==================== SEND & RETRY MESSAGE ====================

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

      // 1. Optimistic UI update (user sees plaintext in the bubble)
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

      // 2. Encrypt payload for network transport
      let networkPayload = trimmedContent;
      if (currentChat) {
        try {
          networkPayload = await encryptMessageContent(trimmedContent, currentChat);
        } catch (encErr) {
          console.warn('E2EE encryption fallback to plaintext:', encErr);
        }
      }

      // 3. Send through WebSocket if ready, otherwise fallback to API
      if (wsClient.isReady()) {
        wsClient.send('message', {
          chatId: activeChatId,
          content: networkPayload,
          clientMsgId,
        });

        // Safety timeout: if ACK not received within 4s, fallback to HTTP API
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

  // ==================== CHAT CREATION & NAVIGATION ====================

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

  const selectChat = useCallback((chatId: string | null) => {
    setActiveChatId(chatId);
  }, []);

  const openSavedMessages = useCallback(() => {
    setActiveChatId('saved-messages');
  }, []);

  // Filter chats by search query and hide empty direct chats until first message
  const filteredChats = useMemo(() => {
    const visibleChats = chats.filter((c) => {
      if (c.id === 'saved-messages' || c.isSavedMessages) return true;
      if (c.isGroup) return true;
      if (c.id === activeChatId) return true;
      return Boolean(c.lastMessage && c.lastMessage.content);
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
  }, [chats, searchQuery, user?.id, activeChatId]);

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
        openSavedMessages,
        sendMessage,
        retryMessage,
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
