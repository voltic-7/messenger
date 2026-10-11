import { useState, useEffect, useCallback } from 'react';
import { CryptoService } from './crypto';
import { KeyPairData } from '../../types';

const STORAGE_KEYS_PREFIX = 'messenger_keys_';
const STORAGE_SESSION_AES = 'messenger_session_aes';

export function useCrypto(username?: string) {
  const [keysData, setKeysData] = useState<KeyPairData | null>(null);
  const [rsaKeyPair, setRsaKeyPair] = useState<{ public?: CryptoKey; private?: CryptoKey }>({});
  const [sessionAesKey, setSessionAesKey] = useState<CryptoKey | null>(null);
  const [sessionAesBase64, setSessionAesBase64] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  // Initialize or restore RSA keys for this user
  useEffect(() => {
    let isMounted = true;

    async function initKeys() {
      setIsInitializing(true);
      try {
        if (!username) {
          setIsInitializing(false);
          return;
        }

        const storedData = localStorage.getItem(`${STORAGE_KEYS_PREFIX}${username}`);
        if (storedData) {
          const parsed: KeyPairData = JSON.parse(storedData);
          const [pubKey, privKey] = await Promise.all([
            CryptoService.importPublicKeyPem(parsed.publicKeyPem),
            CryptoService.importPrivateKeyPem(parsed.privateKeyPem),
          ]);

          if (isMounted) {
            setKeysData(parsed);
            setRsaKeyPair({ public: pubKey, private: privKey });
          }
        } else {
          // Generate new user keys
          const generated = await CryptoService.generateUserKeys();
          localStorage.setItem(`${STORAGE_KEYS_PREFIX}${username}`, JSON.stringify(generated.data));

          if (isMounted) {
            setKeysData(generated.data);
            setRsaKeyPair({
              public: generated.keyPair.publicKey,
              private: generated.keyPair.privateKey,
            });
          }
        }

        // Initialize or restore AES session key
        const storedAes = sessionStorage.getItem(`${STORAGE_SESSION_AES}_${username}`);
        if (storedAes) {
          const importedAes = await CryptoService.importAesKey(storedAes);
          if (isMounted) {
            setSessionAesKey(importedAes);
            setSessionAesBase64(storedAes);
          }
        } else {
          const newAes = await CryptoService.generateAesKey();
          const base64Aes = await CryptoService.exportAesKey(newAes);
          sessionStorage.setItem(`${STORAGE_SESSION_AES}_${username}`, base64Aes);
          if (isMounted) {
            setSessionAesKey(newAes);
            setSessionAesBase64(base64Aes);
          }
        }
      } catch (err) {
        console.error('Failed to initialize crypto keys:', err);
      } finally {
        if (isMounted) {
          setIsInitializing(false);
        }
      }
    }

    initKeys();
    return () => {
      isMounted = false;
    };
  }, [username]);

  // Encrypt plaintext with current session AES key
  const encryptMessage = useCallback(
    async (plaintext: string): Promise<string> => {
      if (!sessionAesKey) {
        throw new Error('AES Session Key is not established yet');
      }
      return await CryptoService.encryptAesGcm(sessionAesKey, plaintext, keysData?.keyFingerprint);
    },
    [sessionAesKey, keysData?.keyFingerprint]
  );

  // Decrypt ciphertext with current session AES key
  const decryptMessage = useCallback(
    async (ciphertext: string): Promise<{ text: string; success: boolean }> => {
      if (!sessionAesKey) {
        return { text: ciphertext, success: false };
      }
      try {
        const text = await CryptoService.decryptAesGcm(sessionAesKey, ciphertext);
        return { text, success: true };
      } catch {
        return { text: '[Зашифрованное сообщение]', success: false };
      }
    },
    [sessionAesKey]
  );

  // Handshake: Wrap AES key with server's RSA Public Key
  const createEncryptedHandshake = useCallback(
    async (serverPublicKeyPem: string): Promise<string> => {
      if (!sessionAesKey) {
        throw new Error('Session AES Key is missing');
      }
      const serverPubKey = await CryptoService.importPublicKeyPem(serverPublicKeyPem);
      return await CryptoService.encryptSessionKeyWithRsa(sessionAesKey, serverPubKey);
    },
    [sessionAesKey]
  );

  return {
    isInitializing,
    keysData,
    rsaKeyPair,
    sessionAesKey,
    sessionAesBase64,
    encryptMessage,
    decryptMessage,
    createEncryptedHandshake,
  };
}
