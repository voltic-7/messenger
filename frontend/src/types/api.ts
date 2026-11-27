import { User } from './user';

export interface AuthResponse {
  token: string;
  user: User;
  encryptedPrivateKey?: string;
}

export type WsEventType =
  | 'auth'
  | 'auth_ack'
  | 'message'
  | 'message_ack'
  | 'read'
  | 'chat.created'
  | 'chat.members_updated'
  | 'chat.keys_synced'
  | 'chat.read'
  | 'chat.read_ack'
  | 'chat.message_read'
  | 'chat.new_message'
  | 'chat.message_ack'
  | 'chat.send_message'
  | 'error'
  | 'ping'
  | 'pong';

export interface WsEventPacket<T = unknown> {
  type: WsEventType;
  payload: T;
  id?: string;
  timestamp?: string;
}
