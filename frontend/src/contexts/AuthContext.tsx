import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, KeyPairData, UserCredentials } from '../types';
import { api, ApiError } from '../services/api';
import { wsClient } from '../services/websocket';
import { CryptoService } from '../security/crypto/crypto';

interface AuthContextType {
  user: User | null;
  token: string | null;
  keysData: KeyPairData | null;
  sessionAesKey: CryptoKey | null;
  sessionAesBase64: string | null;
  isInitializing: boolean;
  isLoading: boolean;
  login: (credentials: UserCredentials) => Promise<void>;
  register: (credentials: UserCredentials) => Promise<void>;
  logout: () => void;
  updateUserPublicKey: (publicKeyPem: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('messenger_auth_token'));
  const [keysData, setKeysData] = useState<KeyPairData | null>(null);
  const [sessionAesKey, setSessionAesKey] = useState<CryptoKey | null>(null);
  const [sessionAesBase64, setSessionAesBase64] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const logout = useCallback(() => {
    wsClient.disconnect();
    api.setToken(null);
    setUser((prevUser) => {
      if (prevUser?.username) {
        sessionStorage.removeItem(`messenger_session_aes_${prevUser.username}`);
      }
      return null;
    });
    setToken(null);
    setKeysData(null);
    setSessionAesKey(null);
    setSessionAesBase64(null);
    localStorage.removeItem('messenger_current_user');
    localStorage.removeItem('messenger_auth_token');
  }, []);

  const initCryptoForUser = useCallback(async (username: string) => {
    try {
      const storedKeys = localStorage.getItem(`messenger_keys_${username}`);
      let userKeys: KeyPairData | null = null;

      if (storedKeys) {
        userKeys = JSON.parse(storedKeys);
      } else {
        const generated = await CryptoService.generateUserKeys();
        userKeys = generated.data;
        localStorage.setItem(`messenger_keys_${username}`, JSON.stringify(userKeys));
      }
      setKeysData(userKeys);

      const storedAes = sessionStorage.getItem(`messenger_session_aes_${username}`);
      if (storedAes) {
        const aes = await CryptoService.importAesKey(storedAes);
        setSessionAesKey(aes);
        setSessionAesBase64(storedAes);
      } else {
        const newAes = await CryptoService.generateAesKey();
        const base64Aes = await CryptoService.exportAesKey(newAes);
        sessionStorage.setItem(`messenger_session_aes_${username}`, base64Aes);
        setSessionAesKey(newAes);
        setSessionAesBase64(base64Aes);
      }
    } catch (err) {
      console.error('Failed to init crypto in AuthProvider:', err);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      const savedUser = localStorage.getItem('messenger_current_user');
      const savedToken = localStorage.getItem('messenger_auth_token');

      if (savedUser && savedToken) {
        try {
          const parsedUser: User = JSON.parse(savedUser);
          if (isMounted) {
            setUser(parsedUser);
            setToken(savedToken);
            api.setToken(savedToken);
          }

          try {
            await initCryptoForUser(parsedUser.username);
          } catch (cryptoErr) {
            console.warn('Crypto init notice during session restore:', cryptoErr);
          }

          wsClient.connect(savedToken);

          // Validate token in the background so expired/deleted sessions auto-logout
          api.getCurrentUser()
            .then((freshUser) => {
              if (!isMounted) return;
              setUser(freshUser);
              localStorage.setItem('messenger_current_user', JSON.stringify(freshUser));
            })
            .catch((err) => {
              if (!isMounted) return;
              if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
                logout();
              }
            });
        } catch (err) {
          console.error('Session restoration failed:', err);
          if (isMounted) {
            logout();
          }
        }
      }
      if (isMounted) {
        setIsInitializing(false);
      }
    }

    restoreSession();
    return () => {
      isMounted = false;
    };
  }, [initCryptoForUser, logout]);

  const login = async (credentials: UserCredentials) => {
    setIsLoading(true);
    try {
      const res = await api.login(credentials);

      // Always prefer decrypting the server vault key with current password so stale local keys are overwritten
      const encKey = res.user?.encryptedPrivateKey || res.encryptedPrivateKey;
      if (encKey) {
        try {
          const decryptedPrivKeyPem = await CryptoService.decryptPrivateKey(encKey, credentials.password);
          const pubKeyPem = res.user?.publicKey || '';
          const fingerprint = pubKeyPem ? await CryptoService.computeFingerprint(pubKeyPem) : '';
          const restoredKeys: KeyPairData = {
            publicKeyPem: pubKeyPem,
            privateKeyPem: decryptedPrivKeyPem,
            keyFingerprint: fingerprint,
          };
          localStorage.setItem(`messenger_keys_${credentials.username}`, JSON.stringify(restoredKeys));
          setKeysData(restoredKeys);
        } catch (decErr) {
          console.error('Failed to decrypt and restore private key:', decErr);
        }
      }

      await initCryptoForUser(credentials.username);

      setUser(res.user);
      setToken(res.token);
      localStorage.setItem('messenger_current_user', JSON.stringify(res.user));
      wsClient.disconnect();
      wsClient.connect(res.token);
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (credentials: UserCredentials) => {
    setIsLoading(true);
    try {
      const generated = await CryptoService.generateUserKeys();
      const encryptedPrivateKey = await CryptoService.encryptPrivateKey(
        generated.data.privateKeyPem,
        credentials.password
      );
      localStorage.setItem(`messenger_keys_${credentials.username}`, JSON.stringify(generated.data));
      setKeysData(generated.data);

      const res = await api.register({
        ...credentials,
        publicKey: generated.data.publicKeyPem,
        encryptedPrivateKey,
      });

      setUser(res.user);
      setToken(res.token);
      localStorage.setItem('messenger_current_user', JSON.stringify(res.user));

      const newAes = await CryptoService.generateAesKey();
      const base64Aes = await CryptoService.exportAesKey(newAes);
      sessionStorage.setItem(`messenger_session_aes_${credentials.username}`, base64Aes);
      setSessionAesKey(newAes);
      setSessionAesBase64(base64Aes);

      wsClient.disconnect();
      wsClient.connect(res.token);
    } finally {
      setIsLoading(false);
    }
  };

  const updateUserPublicKey = (publicKeyPem: string) => {
    if (user) {
      const updated = { ...user, publicKey: publicKeyPem };
      setUser(updated);
      localStorage.setItem('messenger_current_user', JSON.stringify(updated));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        keysData,
        sessionAesKey,
        sessionAesBase64,
        isInitializing,
        isLoading,
        login,
        register,
        logout,
        updateUserPublicKey,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
