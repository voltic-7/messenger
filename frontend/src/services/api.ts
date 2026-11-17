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
        let errorMsg = `Ошибка сервера (${response.status})`;
        try {
          const errorData = await response.json();
          if (errorData && (errorData.error || errorData.message)) {
            errorMsg = errorData.error || errorData.message;
          }
        } catch {
          // ignore non-json error responses
        }
        throw new Error(errorMsg);
      }

      return (await response.json()) as T;
    } catch (err: unknown) {
      if (err instanceof Error) {
        if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
          throw new Error('Не удалось связаться с сервером. Проверьте подключение к сети.');
        }
      }
      throw err;
    }
  }


  // Public API Methods
  async register(credentials: UserCredentials & { publicKey?: string; encryptedPrivateKey?: string }): Promise<AuthResponse> {
    const res = await this.request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    if (res && res.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async login(credentials: UserCredentials): Promise<AuthResponse> {
    const res = await this.request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    if (res && res.token) {
      this.setToken(res.token);
    }
    return res;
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
            id: c.lastMessage.id || (c.lastMessage as any).message_id || '',
            chatId: c.id,
            senderId: c.lastMessage.senderId || (c.lastMessage as any).sender_id || '',
            senderUsername: c.lastMessage.senderUsername || (c.lastMessage as any).sender_username || '',
            content: c.lastMessage.content || c.lastMessage.encryptedContent || '',
            encryptedContent: c.lastMessage.encryptedContent || c.lastMessage.content || '',
            createdAt: c.lastMessage.createdAt || (c.lastMessage as any).created_at || '',
            isRead: Boolean(c.lastMessage.isRead ?? (c.lastMessage as any).is_read ?? false),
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

  async addChatMembers(chatId: string, userIds: string[]): Promise<Chat> {
    return await this.request<Chat>(`/chats/${chatId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userIds }),
    });
  }

  async syncMessageRecipientKeys(
    chatId: string,
    updates: { messageId: string; userId: string; wrappedKey: string }[]
  ): Promise<{ success: boolean; updatedCount: number }> {
    return await this.request<{ success: boolean; updatedCount: number }>(
      `/chats/${chatId}/messages/sync-keys`,
      {
        method: 'POST',
        body: JSON.stringify({ updates }),
      }
    );
  }

  async getMessages(chatId: string, limit: number = 50, before?: string): Promise<Message[]> {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (before) {
      params.append('before', before);
    }
    const msgs = await this.request<any[]>(`/chats/${chatId}/messages?${params.toString()}`);
    return msgs.map((m) => {
      const raw = m.content || m.encryptedContent || '';
      return {
        ...m,
        id: m.id || m.message_id,
        chatId: m.chatId || m.chat_id,
        senderId: m.senderId || m.sender_id,
        senderUsername: m.senderUsername || m.sender_username,
        createdAt: m.createdAt || m.created_at,
        content: raw,
        encryptedContent: raw,
      };
    });
  }

  async sendMessage(chatId: string, content: string): Promise<Message> {
    const res = await this.request<any>(`/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, encryptedContent: content }),
    });
    const raw = res.content || res.encryptedContent || content;
    return {
      ...res,
      id: res.id || res.message_id,
      chatId: res.chatId || res.chat_id,
      senderId: res.senderId || res.sender_id,
      senderUsername: res.senderUsername || res.sender_username,
      createdAt: res.createdAt || res.created_at,
      content: raw,
      encryptedContent: raw,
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

    // Check local keypair by username or ID
    const directKey = localStorage.getItem(`messenger_keys_${userId}`);
    if (directKey) {
      try {
        const parsed = JSON.parse(directKey);
        if (parsed.publicKeyPem) return parsed.publicKeyPem;
      } catch {
        // ignore
      }
    }

    return null;
  }
}

export const api = new ApiClient();
