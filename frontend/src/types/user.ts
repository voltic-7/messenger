export interface User {
  id: string;
  username: string;
  publicKey?: string;
  createdAt?: string;
  lastSeen?: string;
  isOnline?: boolean;
}

export interface UserCredentials {
  username: string;
  password: string;
}

export interface KeyPairData {
  publicKeyPem: string;
  privateKeyPem: string;
  keyFingerprint: string;
}

export interface AuthSession {
  token: string;
  user: User;
  sessionKey?: string; // AES session key (Base64)
}
