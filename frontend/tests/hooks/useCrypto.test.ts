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

  it('supports dual-wrapped hybrid payload for sender and recipient', async () => {
    // Alice (sender)
    const aliceKeys = await CryptoService.generateRsaKeyPair();
    // Bob (recipient)
    const bobKeys = await CryptoService.generateRsaKeyPair();

    // Ephemeral AES
    const ephemeralAes = await CryptoService.generateAesKey();
    const secretText = 'Конфиденциальное сообщение между Алисой и Бобом';

    // Encrypt content with ephemeral AES
    const serializedAes = await CryptoService.encryptAesGcm(ephemeralAes, secretText);
    const parsedPayload = JSON.parse(serializedAes);

    // Wrap for Bob (recipient)
    const wrappedForBob = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, bobKeys.publicKey);
    // Wrap for Alice (sender)
    const wrappedForAlice = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, aliceKeys.publicKey);

    // Bob unwraps and decrypts
    const bobAes = await CryptoService.decryptSessionKeyWithRsa(wrappedForBob, bobKeys.privateKey);
    const bobDecrypted = await CryptoService.decryptAesGcm(bobAes, JSON.stringify(parsedPayload));
    expect(bobDecrypted).toBe(secretText);

    // Alice unwraps and decrypts
    const aliceAes = await CryptoService.decryptSessionKeyWithRsa(wrappedForAlice, aliceKeys.privateKey);
    const aliceDecrypted = await CryptoService.decryptAesGcm(aliceAes, JSON.stringify(parsedPayload));
    expect(aliceDecrypted).toBe(secretText);
  });

  it('encrypts and decrypts private RSA key using password derivation (Zero-Knowledge Key Vault)', async () => {
    const keyPair = await CryptoService.generateRsaKeyPair();
    const originalPrivPem = await CryptoService.exportPrivateKeyPem(keyPair.privateKey);
    const password = 'StrongMasterPassword123!@#';

    const encryptedVaultPayload = await CryptoService.encryptPrivateKey(originalPrivPem, password);
    expect(encryptedVaultPayload).toContain('"v":1');
    expect(encryptedVaultPayload).toContain('"salt"');
    expect(encryptedVaultPayload).toContain('"ciphertext"');

    const decryptedPrivPem = await CryptoService.decryptPrivateKey(encryptedVaultPayload, password);
    expect(decryptedPrivPem).toBe(originalPrivPem);

    const reimportedPrivKey = await CryptoService.importPrivateKeyPem(decryptedPrivPem);
    expect(reimportedPrivKey.algorithm.name).toBe('RSA-OAEP');
  });

  it('fails to decrypt private key with wrong password', async () => {
    const keyPair = await CryptoService.generateRsaKeyPair();
    const originalPrivPem = await CryptoService.exportPrivateKeyPem(keyPair.privateKey);
    const password = 'CorrectPassword456!';
    const wrongPassword = 'IncorrectPassword789!';

    const encryptedVaultPayload = await CryptoService.encryptPrivateKey(originalPrivPem, password);
    await expect(
      CryptoService.decryptPrivateKey(encryptedVaultPayload, wrongPassword)
    ).rejects.toThrow();
  });
});
