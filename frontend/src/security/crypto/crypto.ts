import { EncryptedPayload, KeyPairData } from '../../types';

function getCryptoSubtle(): SubtleCrypto {
  const c = typeof globalThis !== 'undefined' && globalThis.crypto ? globalThis.crypto : (window as any).crypto;
  if (!c || !c.subtle) {
    throw new Error(
      'Web Crypto API (crypto.subtle) недоступен. Браузер блокирует шифрование в небезопасном контексте (HTTP по IP локальной сети). Используйте HTTPS или добавьте адрес в доверенные (chrome://flags/#unsafely-treat-insecure-origin-as-secure).'
    );
  }
  return c.subtle;
}

function getRandomValues(arr: Uint8Array): Uint8Array {
  const c = typeof globalThis !== 'undefined' && globalThis.crypto ? globalThis.crypto : (window as any).crypto;
  return c.getRandomValues(arr);
}

function base64Encode(binary: string): string {
  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(binary);
  }
  return Buffer.from(binary, 'binary').toString('base64');
}

function base64Decode(base64: string): string {
  if (typeof globalThis.atob === 'function') {
    return globalThis.atob(base64);
  }
  return Buffer.from(base64, 'base64').toString('binary');
}

export class CryptoService {
  private static privateKeyCache = new Map<string, CryptoKey>();
  private static publicKeyCache = new Map<string, CryptoKey>();

  static arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return base64Encode(binary);
  }

  static base64ToUint8Array(base64: string): Uint8Array {
    const binary = base64Decode(base64.trim());
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  static encodeUtf8(str: string): Uint8Array {
    return new TextEncoder().encode(str);
  }

  static decodeUtf8(buffer: ArrayBuffer): string {
    return new TextDecoder().decode(buffer);
  }

  static async computeFingerprint(data: string | ArrayBuffer): Promise<string> {
    const subtle = getCryptoSubtle();
    const buffer = typeof data === 'string' ? (this.encodeUtf8(data) as unknown as BufferSource) : (data as BufferSource);
    const hashBuffer = await subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(':');
  }

  static async generateRsaKeyPair(): Promise<CryptoKeyPair> {
    const subtle = getCryptoSubtle();
    return await subtle.generateKey(
      {
        name: 'RSA-OAEP',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']
    );
  }

  static async exportPublicKeyPem(key: CryptoKey): Promise<string> {
    const subtle = getCryptoSubtle();
    const exported = await subtle.exportKey('spki', key);
    const base64 = this.arrayBufferToBase64(exported);
    const formatted = base64.match(/.{1,64}/g)?.join('\n') || base64;
    return `-----BEGIN PUBLIC KEY-----\n${formatted}\n-----END PUBLIC KEY-----`;
  }

  static async exportPrivateKeyPem(key: CryptoKey): Promise<string> {
    const subtle = getCryptoSubtle();
    const exported = await subtle.exportKey('pkcs8', key);
    const base64 = this.arrayBufferToBase64(exported);
    const formatted = base64.match(/.{1,64}/g)?.join('\n') || base64;
    return `-----BEGIN PRIVATE KEY-----\n${formatted}\n-----END PRIVATE KEY-----`;
  }

  static async importPublicKeyPem(pem: string): Promise<CryptoKey> {
    const cached = this.publicKeyCache.get(pem);
    if (cached) return cached;

    const subtle = getCryptoSubtle();
    const cleanBase64 = pem
      .replace(/-----BEGIN PUBLIC KEY-----/g, '')
      .replace(/-----END PUBLIC KEY-----/g, '')
      .replace(/\s+/g, '');
    const binaryDer = this.base64ToUint8Array(cleanBase64);
    const key = await subtle.importKey(
      'spki',
      binaryDer as unknown as BufferSource,
      {
        name: 'RSA-OAEP',
        hash: 'SHA-256',
      },
      true,
      ['encrypt', 'wrapKey']
    );
    this.publicKeyCache.set(pem, key);
    return key;
  }

  static async importPrivateKeyPem(pem: string): Promise<CryptoKey> {
    const cached = this.privateKeyCache.get(pem);
    if (cached) return cached;

    const subtle = getCryptoSubtle();
    const cleanBase64 = pem
      .replace(/-----BEGIN PRIVATE KEY-----/g, '')
      .replace(/-----END PRIVATE KEY-----/g, '')
      .replace(/\s+/g, '');
    const binaryDer = this.base64ToUint8Array(cleanBase64);
    const key = await subtle.importKey(
      'pkcs8',
      binaryDer as unknown as BufferSource,
      {
        name: 'RSA-OAEP',
        hash: 'SHA-256',
      },
      true,
      ['decrypt', 'unwrapKey']
    );
    this.privateKeyCache.set(pem, key);
    return key;
  }

  static async generateUserKeys(): Promise<{ keyPair: CryptoKeyPair; data: KeyPairData }> {
    const keyPair = await this.generateRsaKeyPair();
    const publicKeyPem = await this.exportPublicKeyPem(keyPair.publicKey);
    const privateKeyPem = await this.exportPrivateKeyPem(keyPair.privateKey);
    const keyFingerprint = await this.computeFingerprint(publicKeyPem);

    return {
      keyPair,
      data: {
        publicKeyPem,
        privateKeyPem,
        keyFingerprint,
      },
    };
  }

  static async generateAesKey(): Promise<CryptoKey> {
    const subtle = getCryptoSubtle();
    return await subtle.generateKey(
      {
        name: 'AES-GCM',
        length: 256,
      },
      true,
      ['encrypt', 'decrypt']
    );
  }

  static async exportAesKey(key: CryptoKey): Promise<string> {
    const subtle = getCryptoSubtle();
    const raw = await subtle.exportKey('raw', key);
    return this.arrayBufferToBase64(raw);
  }

  static async importAesKey(base64Key: string): Promise<CryptoKey> {
    const subtle = getCryptoSubtle();
    const raw = this.base64ToUint8Array(base64Key);
    return await subtle.importKey(
      'raw',
      raw as unknown as BufferSource,
      {
        name: 'AES-GCM',
        length: 256,
      },
      true,
      ['encrypt', 'decrypt']
    );
  }

  static async encryptAesGcm(key: CryptoKey, plaintext: string, senderFingerprint?: string): Promise<string> {
    const subtle = getCryptoSubtle();
    const iv = getRandomValues(new Uint8Array(12));
    const encodedData = this.encodeUtf8(plaintext);

    const ciphertextBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
      },
      key,
      encodedData as unknown as BufferSource
    );

    const payload: EncryptedPayload = {
      iv: this.arrayBufferToBase64(iv),
      ciphertext: this.arrayBufferToBase64(ciphertextBuffer),
      algorithm: 'AES-GCM-256',
      senderKeyFingerprint: senderFingerprint,
    };

    return JSON.stringify(payload);
  }

  static async decryptAesGcm(key: CryptoKey, serializedPayload: string): Promise<string> {
    const subtle = getCryptoSubtle();
    try {
      const payload: EncryptedPayload = JSON.parse(serializedPayload);
      if (!payload.iv || !payload.ciphertext) {
        throw new Error('Invalid payload structure: missing iv or ciphertext');
      }

      const iv = this.base64ToUint8Array(payload.iv);
      const ciphertext = this.base64ToUint8Array(payload.ciphertext);

      const decryptedBuffer = await subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv as unknown as BufferSource,
        },
        key,
        ciphertext as unknown as BufferSource
      );

      return this.decodeUtf8(decryptedBuffer);
    } catch (err) {
      if (!serializedPayload.startsWith('{')) {
        return serializedPayload;
      }
      throw err;
    }
  }

  static async encryptSessionKeyWithRsa(aesKey: CryptoKey, rsaPublicKey: CryptoKey): Promise<string> {
    const subtle = getCryptoSubtle();
    const rawAes = await subtle.exportKey('raw', aesKey);
    const encrypted = await subtle.encrypt(
      {
        name: 'RSA-OAEP',
      },
      rsaPublicKey,
      rawAes
    );
    return this.arrayBufferToBase64(encrypted);
  }

  static async decryptSessionKeyWithRsa(encryptedBase64: string, rsaPrivateKey: CryptoKey): Promise<CryptoKey> {
    const subtle = getCryptoSubtle();
    const encryptedBytes = this.base64ToUint8Array(encryptedBase64);
    const rawAes = await subtle.decrypt(
      {
        name: 'RSA-OAEP',
      },
      rsaPrivateKey,
      encryptedBytes as unknown as BufferSource
    );

    return await subtle.importKey(
      'raw',
      rawAes,
      {
        name: 'AES-GCM',
        length: 256,
      },
      true,
      ['encrypt', 'decrypt']
    );
  }

  static async deriveKeyFromPassword(password: string, salt: Uint8Array): Promise<CryptoKey> {
    const subtle = getCryptoSubtle();
    const pwUtf8 = this.encodeUtf8(password);
    const baseKey = await subtle.importKey(
      'raw',
      pwUtf8 as unknown as BufferSource,
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return await subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt as unknown as BufferSource,
        iterations: 100000,
        hash: 'SHA-256',
      },
      baseKey,
      {
        name: 'AES-GCM',
        length: 256,
      },
      false,
      ['encrypt', 'decrypt']
    );
  }

  static async encryptPrivateKey(privateKeyPem: string, password: string, saltBytes?: Uint8Array): Promise<string> {
    const salt = saltBytes || getRandomValues(new Uint8Array(16));
    const derivedKey = await this.deriveKeyFromPassword(password, salt);
    const subtle = getCryptoSubtle();
    const iv = getRandomValues(new Uint8Array(12));
    const encodedPem = this.encodeUtf8(privateKeyPem);

    const ciphertextBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
      },
      derivedKey,
      encodedPem as unknown as BufferSource
    );

    return JSON.stringify({
      v: 1,
      salt: this.arrayBufferToBase64(salt),
      iv: this.arrayBufferToBase64(iv),
      ciphertext: this.arrayBufferToBase64(ciphertextBuffer),
    });
  }

  static async decryptPrivateKey(encryptedPayloadStr: string, password: string): Promise<string> {
    const payload = JSON.parse(encryptedPayloadStr);
    const salt = this.base64ToUint8Array(payload.salt);
    const iv = this.base64ToUint8Array(payload.iv);
    const ciphertext = this.base64ToUint8Array(payload.ciphertext);

    const derivedKey = await this.deriveKeyFromPassword(password, salt);
    const subtle = getCryptoSubtle();

    const decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
      },
      derivedKey,
      ciphertext as unknown as BufferSource
    );

    return this.decodeUtf8(decryptedBuffer);
  }
}
