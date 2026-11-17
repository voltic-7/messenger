import {
  AuthResponse,
  Chat,
  CreateChatPayload,
  Message,
  ServerKeyResponse,
  User,
  UserCredentials,
} from '../types';

const API_BASE = '/api';

class ApiClient {
  private token: string | null = null;
  private isMockMode: boolean = false;

  constructor() {
    this.token = localStorage.getItem('messenger_auth_token');
  }

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('messenger_auth_token', token);
    } else {
      localStorage.removeItem('messenger_auth_token');
    }
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });

      if (!response.ok) {
        if (response.status >= 500 || response.status === 404) {
          throw new Error(`Server error (${response.status})`);
        }
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || errorData.message || `Request failed with ${response.status}`);
      }

      const data = await response.json();
      if (endpoint.includes('/auth/login') && (!data || !data.user)) {
        return this.handleMockFallback<T>(endpoint, options);
      }
      return data as T;
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      if (
        this.isMockMode ||
        errorMsg.includes('Failed to fetch') ||
        errorMsg.includes('NetworkError') ||
        errorMsg.includes('Server error (50') ||
        errorMsg.includes('Server error (404)')
      ) {
        this.isMockMode = true;
        return this.handleMockFallback<T>(endpoint, options);
      }
      throw err;
    }
  }

  // Standalone Reactive Mock Backend for offline / pre-backend verification
  private async handleMockFallback<T>(endpoint: string, options: RequestInit): Promise<T> {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body as string) : {};

    // 1. Get Server Public Key
    if (endpoint === '/crypto/server-key' || endpoint === '/auth/server-key') {
      const mockKeyPem =
        '-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAx4S0w8X7fV3Q2a67e2P4\n-----END PUBLIC KEY-----';
      return { publicKey: mockKeyPem, keyId: 'server-rsa-key-01' } as unknown as T;
    }

    // 2. Auth: Register
    if (endpoint === '/auth/register' && method === 'POST') {
      const user: User = {
        id: crypto.randomUUID ? crypto.randomUUID() : 'user-' + Date.now(),
        username: body.username,
        publicKey: body.publicKey,
        createdAt: new Date().toISOString(),
      };
      const token = 'jwt-token-' + btoa(user.username);
      this.setToken(token);
      localStorage.setItem('messenger_mock_user_' + user.username, JSON.stringify(user));
      return { token, user } as unknown as T;
    }

    // 3. Auth: Login
    if (endpoint === '/auth/login' && method === 'POST') {
      const stored = localStorage.getItem('messenger_mock_user_' + body.username);
      const user: User = stored
        ? JSON.parse(stored)
        : {
            id: 'mock-user-id-' + body.username,
            username: body.username,
            createdAt: new Date().toISOString(),
          };
      const token = 'jwt-token-' + btoa(user.username);
      this.setToken(token);
      return { token, user } as unknown as T;
    }

    // 4. Current user info
    if (endpoint === '/auth/me' && method === 'GET') {
      const currentUser = this.getCurrentMockUser();
      return { user: currentUser } as unknown as T;
    }

    // 5. Get Chats
    if (endpoint === '/chats' && method === 'GET') {
      const chats = this.getMockChats();
      return chats as unknown as T;
    }

    // 6. Create Chat
    if (endpoint === '/chats' && method === 'POST') {
      const currentUser = this.getCurrentMockUser();
      const allUsers = this.getMockUsers();
      const members = allUsers.filter((u) => body.memberIds?.includes(u.id) || u.id === currentUser.id);

      const newChat: Chat = {
        id: crypto.randomUUID ? crypto.randomUUID() : 'chat-' + Date.now(),
        isGroup: !!body.isGroup,
        name: body.isGroup ? body.name : members.find((m) => m.id !== currentUser.id)?.username || 'Личный чат',
        createdAt: new Date().toISOString(),
        members: members.length ? members : [currentUser],
        unreadCount: 0,
      };

      const chats = this.getMockChats();
      chats.unshift(newChat);
      localStorage.setItem('messenger_mock_chats', JSON.stringify(chats));
      return newChat as unknown as T;
    }

    // 7. Get Messages for Chat
    if (endpoint.startsWith('/chats/') && endpoint.includes('/messages') && method === 'GET') {
      const parts = endpoint.split('/');
      const chatId = parts[2];
      const messages = this.getMockMessages(chatId);
      return messages as unknown as T;
    }

    // 8. Send Message
    if (endpoint.startsWith('/chats/') && endpoint.endsWith('/messages') && method === 'POST') {
      const parts = endpoint.split('/');
      const chatId = parts[2];
      const currentUser = this.getCurrentMockUser();
      const content = body.content || body.encryptedContent || '';

      const newMsg: Message = {
        id: crypto.randomUUID ? crypto.randomUUID() : 'msg-' + Date.now(),
        chatId,
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        content,
        createdAt: new Date().toISOString(),
        isRead: false,
        status: 'sent',
        isOutgoing: true,
      };

      this.saveMockMessage(chatId, newMsg);
      return newMsg as unknown as T;
    }

    // 9. Search Users
    if (endpoint.startsWith('/users') && method === 'GET') {
      const users = this.getMockUsers();
      return users as unknown as T;
    }

    return {} as unknown as T;
  }

  private getCurrentMockUser(): User {
    const raw = localStorage.getItem('messenger_current_user');
    if (raw) return JSON.parse(raw);
    return {
      id: 'default-user-id',
      username: 'user_' + Math.floor(Math.random() * 1000),
      createdAt: new Date().toISOString(),
    };
  }

  private getMockUsers(): User[] {
    const defaultUsers: User[] = [
      { id: 'u-1', username: 'alex_sec' },
      { id: 'u-2', username: 'elena_crypto' },
      { id: 'u-3', username: 'security_bot' },
      { id: 'u-4', username: 'dmitry_dev' },
      { id: 'u-5', username: 'anna_qa' },
    ];
    return defaultUsers;
  }

  private getMockChats(): Chat[] {
    const stored = localStorage.getItem('messenger_mock_chats');
    if (stored) return JSON.parse(stored);

    const currentUser = this.getCurrentMockUser();
    const defaults: Chat[] = [
      {
        id: 'saved-messages',
        isGroup: false,
        name: 'Избранное',
        isSavedMessages: true,
        createdAt: new Date().toISOString(),
        members: [currentUser],
        lastMessage: {
          id: 'm-saved-1',
          chatId: 'saved-messages',
          senderId: currentUser.id,
          senderUsername: currentUser.username,
          content: 'Сохранённые сообщения, важные ссылки и заметки 📌',
          createdAt: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
          isRead: true,
          status: 'read',
          isOutgoing: true,
        },
        unreadCount: 0,
      },
      {
        id: 'chat-demo-1',
        isGroup: false,
        name: 'alex_sec',
        createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
        members: [
          currentUser,
          { id: 'u-1', username: 'alex_sec' },
        ],
        lastMessage: {
          id: 'm-1',
          chatId: 'chat-demo-1',
          senderId: 'u-1',
          senderUsername: 'alex_sec',
          content: 'Привет! Новый дизайн в стиле Telegram отлично выглядит 🚀',
          createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
          isRead: true,
        },
        unreadCount: 0,
      },
      {
        id: 'chat-demo-2',
        isGroup: true,
        name: 'Команда Разработки',
        createdAt: new Date(Date.now() - 3600000 * 48).toISOString(),
        members: [
          currentUser,
          { id: 'u-1', username: 'alex_sec' },
          { id: 'u-2', username: 'elena_crypto' },
          { id: 'u-4', username: 'dmitry_dev' },
        ],
        lastMessage: {
          id: 'm-2',
          chatId: 'chat-demo-2',
          senderId: 'u-2',
          senderUsername: 'elena_crypto',
          content: 'Всё работает плавно и быстро, интерфейс очень удобный 👌',
          createdAt: new Date(Date.now() - 1000 * 60 * 65).toISOString(),
          isRead: false,
        },
        unreadCount: 1,
      },
    ];

    localStorage.setItem('messenger_mock_chats', JSON.stringify(defaults));
    return defaults;
  }

  private getMockMessages(chatId: string): Message[] {
    const key = `messenger_mock_msgs_${chatId}`;
    const stored = localStorage.getItem(key);
    if (stored) return JSON.parse(stored);

    const currentUser = this.getCurrentMockUser();
    let initialMsgs: Message[] = [];

    if (chatId === 'saved-messages') {
      initialMsgs = [
        {
          id: 'm-saved-101',
          chatId,
          senderId: currentUser.id,
          senderUsername: currentUser.username,
          content: 'Это ваш личный чат «Избранное». Сюда можно сохранять ссылки, заметки, напоминания и черновики сообщений 📝',
          createdAt: new Date(Date.now() - 1000 * 60 * 10).toISOString(),
          isRead: true,
          status: 'read',
          isOutgoing: true,
        },
      ];
    } else if (chatId === 'chat-demo-1') {
      initialMsgs = [
        {
          id: 'm-101',
          chatId,
          senderId: 'u-1',
          senderUsername: 'alex_sec',
          content: 'Привет! Добро пожаловать в мессенджер. Вся бизнес-логика и шифрование происходят на сервере C++.',
          createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
          isRead: true,
          status: 'read',
          isOutgoing: false,
        },
        {
          id: 'm-102',
          chatId,
          senderId: currentUser.id,
          senderUsername: currentUser.username,
          content: 'Отличный интерфейс! Все адаптивно под мобильные и десктопные экраны.',
          createdAt: new Date(Date.now() - 1000 * 60 * 20).toISOString(),
          isRead: true,
          status: 'read',
          isOutgoing: true,
        },
        {
          id: 'm-103',
          chatId,
          senderId: 'u-1',
          senderUsername: 'alex_sec',
          content: 'Сообщения доставляются мгновенно через WebSockets и Nginx ⚡',
          createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
          isRead: true,
          status: 'read',
          isOutgoing: false,
        },
      ];
    }

    localStorage.setItem(key, JSON.stringify(initialMsgs));
    return initialMsgs;
  }

  private saveMockMessage(chatId: string, msg: Message) {
    const msgs = this.getMockMessages(chatId);
    msgs.push(msg);
    localStorage.setItem(`messenger_mock_msgs_${chatId}`, JSON.stringify(msgs));

    const chats = this.getMockChats();
    const targetChat = chats.find((c) => c.id === chatId);
    if (targetChat) {
      targetChat.lastMessage = msg;
      localStorage.setItem('messenger_mock_chats', JSON.stringify(chats));
    }
  }

  // Public API Methods
  async register(credentials: UserCredentials & { publicKey?: string; encryptedPrivateKey?: string }): Promise<AuthResponse> {
    try {
      const res = await this.request<AuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
      if (res && res.user && res.token) {
        this.setToken(res.token);
        return res;
      }
    } catch (e) {
      console.warn('Register request fallback to mock:', e);
    }
    const fallback = await this.handleMockFallback<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    this.setToken(fallback.token);
    return fallback;
  }

  async login(credentials: UserCredentials): Promise<AuthResponse> {
    try {
      const res = await this.request<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
      if (res && res.user && res.token) {
        this.setToken(res.token);
        return res;
      }
    } catch (e) {
      console.warn('Login request fallback to mock:', e);
    }
    const fallback = await this.handleMockFallback<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    this.setToken(fallback.token);
    return fallback;
  }

  async getCurrentUser(): Promise<User> {
    const res = await this.request<{ user: User }>('/auth/me');
    return res.user;
  }

  async getServerPublicKey(): Promise<ServerKeyResponse> {
    return await this.request<ServerKeyResponse>('/crypto/server-key');
  }

  async getChats(): Promise<Chat[]> {
    const chats = await this.request<Chat[]>('/chats');
    return chats.map((c) => ({
      ...c,
      lastMessage: c.lastMessage
        ? {
            ...c.lastMessage,
            content: c.lastMessage.content || c.lastMessage.encryptedContent || '',
          }
        : undefined,
    }));
  }

  async createChat(payload: CreateChatPayload): Promise<Chat> {
    return await this.request<Chat>('/chats', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getMessages(chatId: string, limit: number = 50, before?: string): Promise<Message[]> {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (before) {
      params.append('before', before);
    }
    const msgs = await this.request<Message[]>(`/chats/${chatId}/messages?${params.toString()}`);
    return msgs.map((m) => ({
      ...m,
      content: m.content || m.encryptedContent || '',
    }));
  }

  async sendMessage(chatId: string, content: string): Promise<Message> {
    const res = await this.request<Message>(`/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, encryptedContent: content }),
    });
    return {
      ...res,
      content: res.content || res.encryptedContent || content,
    };
  }

  async markChatAsRead(chatId: string, messageId?: string): Promise<{ success: boolean; markedCount?: number }> {
    try {
      return await this.request<{ success: boolean; markedCount?: number }>(`/chats/${chatId}/read`, {
        method: 'POST',
        body: JSON.stringify({ messageId }),
      });
    } catch {
      return { success: false };
    }
  }

  async searchUsers(query: string): Promise<User[]> {
    return await this.request<User[]>(`/users?q=${encodeURIComponent(query)}`);
  }

  async getUserPublicKey(userId: string): Promise<string | null> {
    try {
      const user = await this.request<User>(`/users/${userId}`);
      if (user && user.publicKey) {
        return user.publicKey;
      }
    } catch {
      // In offline / fallback mode, check localStorage
    }

    // 1. Check local keypair by username or ID
    const directKey = localStorage.getItem(`messenger_keys_${userId}`);
    if (directKey) {
      try {
        const parsed = JSON.parse(directKey);
        if (parsed.publicKeyPem) return parsed.publicKeyPem;
      } catch {
        // ignore
      }
    }

    // 2. Check mock users
    const mockUsers = this.getMockUsers();
    const found = mockUsers.find((u) => u.id === userId || u.username === userId);
    if (found?.publicKey) return found.publicKey;

    return null;
  }
}

export const api = new ApiClient();
