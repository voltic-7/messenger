export interface EncryptedPayload {
  iv: string;
  ciphertext: string;
  algorithm: 'AES-GCM-256';
  senderKeyFingerprint?: string;
  wrappedKey?: string;
  senderWrappedKey?: string;
  recipientKeys?: Record<string, string>;
}

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface Message {
  id: string;
  chatId: string;
  senderId: string | null;
  senderUsername?: string;
  content: string;
  encryptedContent?: string;
  createdAt: string;
  isRead: boolean;
  status?: MessageStatus;
  isOutgoing?: boolean;
}

export interface SendMessagePayload {
  chatId: string;
  content: string;
}
