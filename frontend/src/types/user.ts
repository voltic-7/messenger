export interface User {
  id: string;
  username: string;
  publicKey?: string;
  encryptedPrivateKey?: string;
  createdAt?: string;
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
