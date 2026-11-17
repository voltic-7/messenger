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
  sendMessage: (content: string) => Promise<void>;
  retryMessage: (messageId: string) => Promise<void>;
  createDirectChat: (user: User) => Promise<Chat>;
  createGroupChat: (name: string, memberIds: string[]) => Promise<Chat>;
  addChatMembers: (chatId: string, userIds: string[]) => Promise<void>;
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
        // 1. Direct 1-on-1 Chat Hybrid Encryption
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

  // Load chats on authentication with decrypted lastMessage previews
  const refreshChats = useCallback(async () => {
    if (!user) return;
    setIsLoadingChats(true);
    try {
      const fetchedChats = await api.getChats();
      const decryptedChats = await Promise.all(
        fetchedChats.map(async (c) => {
          if (c.lastMessage?.content) {
            const rawContent = c.lastMessage.encryptedContent || c.lastMessage.content;
            const dec = await decryptMessageContent(rawContent);
            const senderId = c.lastMessage.senderId || (c.lastMessage as any).sender_id;
            const senderMember = c.members?.find((m) => m.id === senderId || (m as any).userId === senderId);
            const resolvedSenderUsername = c.lastMessage.senderUsername || (c.lastMessage as any).sender_username || senderMember?.username;
            return {
              ...c,
              lastMessage: {
                ...c.lastMessage,
                senderId,
                senderUsername: resolvedSenderUsername,
                content: dec,
                encryptedContent: rawContent,
                isOutgoing: senderId === user.id || resolvedSenderUsername === user.username,
              },
            };
          }
          return c;
        })
      );
      setChats(decryptedChats);
    } catch (err) {
      console.error('Failed to load chats:', err);
      setChats([]);
    } finally {
      setIsLoadingChats(false);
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
        const currentChat = chats.find((c) => c.id === activeChatId) || activeChat;
        const processed = await Promise.all(
          rawMsgs.map(async (m) => {
            const rawContent = m.content || m.encryptedContent || '';
            const decryptedContent = await decryptMessageContent(rawContent);
            const senderId = m.senderId || (m as any).sender_id;
            const senderMember = currentChat?.members?.find(
              (mem) => mem.id === senderId || (mem as any).userId === senderId
            );
            const resolvedSenderUsername = m.senderUsername || (m as any).sender_username || senderMember?.username;
            return {
              ...m,
              senderId,
              senderUsername: resolvedSenderUsername,
              content: decryptedContent,
              encryptedContent: rawContent,
              isOutgoing: senderId === user.id || resolvedSenderUsername === user.username,
            };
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
      const incomingChatId = incoming.chatId || incoming.chat_id;
      const targetChat = chats.find((c) => c.id === incomingChatId) || (activeChatId === incomingChatId ? activeChat : null);
      const senderId = incoming.senderId || incoming.sender_id || incoming.from_user_id;
      const senderMember = targetChat?.members?.find(
        (m) => m.id === senderId || (m as any).userId === senderId
      );
      const resolvedSenderUsername = incoming.senderUsername || incoming.sender_username || senderMember?.username;

      const isOutgoing = senderId === user.id || resolvedSenderUsername === user.username;
      const rawContent = incoming.content || incoming.encryptedContent || '';
      const decryptedContent = await decryptMessageContent(rawContent);
      const isCurrentChat = incomingChatId === activeChatId;

      const enrichedMsg: Message = {
        ...incoming,
        id: incoming.id || incoming.message_id,
        chatId: incomingChatId,
        senderId,
        senderUsername: resolvedSenderUsername,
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

    const handleMembersUpdated = (payload: any) => {
      if (!payload || !payload.chatId) return;
      if (payload.members) {
        setChats((prev) =>
          prev.map((c) =>
            c.id === payload.chatId ? { ...c, members: payload.members } : c
          )
        );
      }
      refreshChats();
    };
    const unsubMembersUpdated = wsClient.on('chat.members_updated' as any, handleMembersUpdated);

    const handleKeysSynced = async (payload: any) => {
      const targetChatId = payload?.chatId || payload?.chat_id;
      if (!targetChatId) return;

      try {
        const rawMsgs = await api.getMessages(targetChatId);
        const targetChat = chats.find((c) => c.id === targetChatId) || (activeChatId === targetChatId ? activeChat : null);
        const processed = await Promise.all(
          rawMsgs.map(async (m) => {
            const rawContent = m.encryptedContent || m.content || '';
            const decryptedContent = await decryptMessageContent(rawContent);
            const senderId = m.senderId || (m as any).sender_id;
            const senderMember = targetChat?.members?.find(
              (mem) => mem.id === senderId || (mem as any).userId === senderId
            );
            const resolvedSenderUsername = m.senderUsername || (m as any).sender_username || senderMember?.username;
            return {
              ...m,
              senderId,
              senderUsername: resolvedSenderUsername,
              content: decryptedContent,
              encryptedContent: rawContent,
              isOutgoing: senderId === user.id || resolvedSenderUsername === user.username,
            };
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
    const unsubKeysSynced = wsClient.on('chat.keys_synced' as any, handleKeysSynced);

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
      unsubMembersUpdated();
      unsubAck1();
      unsubAck2();
      unsubRead1();
      unsubRead2();
      unsubKeysSynced();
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

      setMessagesMap((prev) => ({
        ...prev,
        [activeChatId]: (prev[activeChatId] || []).map((m) =>
          m.id === clientMsgId ? { ...m, encryptedContent: networkPayload } : m
        ),
      }));

      // 3. Send through WebSocket if ready, otherwise fallback to API
      if (wsClient.isReady()) {
        wsClient.send('message', {
          chatId: activeChatId,
          content: networkPayload,
          clientMsgId,
          senderUsername: user.username,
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
            (m) => userIds.includes(m.id || (m as any).userId) && m.publicKey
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
                importedMemberKeys.push({ userId: member.id || (member as any).userId, cryptoKey: pubKey });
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
        sendMessage,
        retryMessage,
        createDirectChat,
        createGroupChat,
        addChatMembers,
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
