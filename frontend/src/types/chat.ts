import { User } from './user';
import { Message } from './message';

export interface Chat {
  id: string;
  isGroup: boolean;
  name: string | null;
  createdAt: string;
  members: User[];
  lastMessage?: Message;
  unreadCount?: number;
}

export interface CreateChatPayload {
  isGroup: boolean;
  name?: string;
  memberIds: string[];
}
