import { User } from './user';

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  serverPublicKey?: string;
  encryptedPrivateKey?: string;
}

export interface ServerKeyResponse {
  publicKey: string;
  keyId: string;
}

// WebSocket event packets
export type WsEventType =
  | 'auth'
  | 'auth_ack'
  | 'handshake'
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

export interface AddMembersPayload {
  userIds: string[];
}

export interface WsEventPacket<T = unknown> {
  type: WsEventType;
  payload: T;
  id?: string;
  timestamp?: string;
}

export interface WsAuthPayload {
  token: string;
  encryptedSessionKey?: string;
}

export interface WsMessagePayload {
  chatId: string;
  content: string;
  clientMsgId?: string;
}

export interface WsReadPayload {
  chatId: string;
  messageId: string;
  userId: string;
}
