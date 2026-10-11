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
}

export interface ServerKeyResponse {
  publicKey: string;
  keyId: string;
}

// WebSocket event packets
export type WsEventType =
  | 'auth'
  | 'handshake'
  | 'message'
  | 'message_ack'
  | 'read'
  | 'typing'
  | 'status'
  | 'error'
  | 'ping'
  | 'pong';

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

export interface WsTypingPayload {
  chatId: string;
  userId: string;
  username: string;
  isTyping: boolean;
}

export interface WsStatusPayload {
  userId: string;
  isOnline: boolean;
  lastSeen?: string;
}

export interface WsReadPayload {
  chatId: string;
  messageId: string;
  userId: string;
}
