import { describe, it, expect } from 'vitest';
import { CryptoService } from '../../src/security/crypto/crypto';

describe('Hybrid Crypto Service (RSA-OAEP + AES-GCM)', () => {
  it('generates SHA-256 fingerprint properly', async () => {
    const data = 'messenger-crypto-test';
    const fingerprint = await CryptoService.computeFingerprint(data);
    expect(fingerprint).toMatch(/^([0-9A-F]{2}:){7}[0-9A-F]{2}$/);
  });

  it('generates and exports/imports RSA key pair', async () => {
    const keyPair = await CryptoService.generateRsaKeyPair();
    expect(keyPair.publicKey).toBeDefined();
    expect(keyPair.privateKey).toBeDefined();

    const publicPem = await CryptoService.exportPublicKeyPem(keyPair.publicKey);
    expect(publicPem).toContain('-----BEGIN PUBLIC KEY-----');
    expect(publicPem).toContain('-----END PUBLIC KEY-----');

    const importedPubKey = await CryptoService.importPublicKeyPem(publicPem);
    expect(importedPubKey.algorithm.name).toBe('RSA-OAEP');
  });

  it('generates, encrypts and decrypts with AES-GCM-256', async () => {
    const aesKey = await CryptoService.generateAesKey();
    const secretMessage = 'Секретное сообщение для проверки сквозного шифрования!';

    const encryptedPayload = await CryptoService.encryptAesGcm(aesKey, secretMessage);
    expect(encryptedPayload).toContain('"algorithm":"AES-GCM-256"');
    expect(encryptedPayload).toContain('"iv"');
    expect(encryptedPayload).toContain('"ciphertext"');

    const decrypted = await CryptoService.decryptAesGcm(aesKey, encryptedPayload);
    expect(decrypted).toBe(secretMessage);
  });

  it('performs end-to-end hybrid key exchange (RSA wraps AES key)', async () => {
    // 1. Server generates RSA keypair
    const serverRsa = await CryptoService.generateRsaKeyPair();

    // 2. Client generates AES session key
    const clientAes = await CryptoService.generateAesKey();

    // 3. Client wraps AES key with Server RSA Public Key
    const encryptedSessionKeyBase64 = await CryptoService.encryptSessionKeyWithRsa(
      clientAes,
      serverRsa.publicKey
    );
    expect(encryptedSessionKeyBase64).toBeDefined();

    // 4. Server unwraps AES key using RSA Private Key
    const serverDecryptedAes = await CryptoService.decryptSessionKeyWithRsa(
      encryptedSessionKeyBase64,
      serverRsa.privateKey
    );

    // 5. Client encrypts payload
    const plaintext = 'Передача защищенных данных через Crow C++ WebSocket';
    const ciphertextPayload = await CryptoService.encryptAesGcm(clientAes, plaintext);

    // 6. Server decrypts payload using unwrapped AES key
    const serverDecryptedText = await CryptoService.decryptAesGcm(serverDecryptedAes, ciphertextPayload);
    expect(serverDecryptedText).toBe(plaintext);
  });
});
