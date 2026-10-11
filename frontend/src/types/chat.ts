import { User } from './user';
import { Message } from './message';

export interface ChatMember {
  chatId: string;
  userId: string;
  user?: User;
  joinedAt: string;
}

export interface Chat {
  id: string;
  isGroup: boolean;
  name: string | null;
  createdAt: string;
  members: User[];
  lastMessage?: Message;
  unreadCount?: number;
  isSavedMessages?: boolean;
}

export interface CreateChatPayload {
  isGroup: boolean;
  name?: string;
  memberIds: string[];
}
