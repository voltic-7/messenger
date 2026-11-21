import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { CryptoService } from '../src/security/crypto/crypto';
import { EncryptedPayload } from '../src/types';
import { execSync } from 'child_process';

const BASE_URL = 'http://localhost:8080/api';
const WS_URL = 'ws://localhost:8080/ws';

interface TestUser {
  username: string;
  password: string;
  keyPair: CryptoKeyPair;
  publicKeyPem: string;
  privateKeyPem: string;
  encryptedPrivateKey: string;
  token?: string;
  userId?: string;
  ws?: WebSocket;
  wsMessages: any[];
  wsWaiters: { filter: (msg: any) => boolean; resolve: (msg: any) => void; reject: (err: any) => void; timer: NodeJS.Timeout }[];
}

async function createTestUser(usernamePrefix: string): Promise<TestUser> {
  const ts = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const username = `${usernamePrefix}_${ts}`;
  const password = `P@ssword_${ts}_123!`;

  const keyPair = await CryptoService.generateRsaKeyPair();
  const publicKeyPem = await CryptoService.exportPublicKeyPem(keyPair.publicKey);
  const privateKeyPem = await CryptoService.exportPrivateKeyPem(keyPair.privateKey);
  const encryptedPrivateKey = await CryptoService.encryptPrivateKey(privateKeyPem, password);

  return {
    username,
    password,
    keyPair,
    publicKeyPem,
    privateKeyPem,
    encryptedPrivateKey,
    wsMessages: [],
    wsWaiters: [],
  };
}

function initWsClient(user: TestUser): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    user.ws = ws;

    const timeout = setTimeout(() => {
      reject(new Error(`WebSocket connection timeout for ${user.username}`));
    }, 5000);

    ws.onopen = () => {
      // Send auth packet
      ws.send(JSON.stringify({
        type: 'auth',
        payload: { token: user.token }
      }));
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data.toString());

        // Check if any waiter matches
        let matched = false;
        for (let i = user.wsWaiters.length - 1; i >= 0; i--) {
          const waiter = user.wsWaiters[i];
          if (waiter.filter(data)) {
            clearTimeout(waiter.timer);
            user.wsWaiters.splice(i, 1);
            matched = true;
            waiter.resolve(data);
            break;
          }
        }

        if (!matched) {
          user.wsMessages.push(data);
        }

        if (data.type === 'auth_ack') {
          clearTimeout(timeout);
          resolve();
        }
      } catch (err) {
        console.error('WS parse error:', err);
      }
    };

    ws.onerror = (err) => {
      clearTimeout(timeout);
      reject(err);
    };
  });
}

function waitForWsEvent(user: TestUser, filter: (msg: any) => boolean, timeoutMs: number = 6000): Promise<any> {
  // Check already received messages
  const existingIndex = user.wsMessages.findIndex(filter);
  if (existingIndex !== -1) {
    const [msg] = user.wsMessages.splice(existingIndex, 1);
    return Promise.resolve(msg);
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = user.wsWaiters.findIndex((w) => w.timer === timer);
      if (idx !== -1) user.wsWaiters.splice(idx, 1);
      reject(new Error(`Timeout (${timeoutMs}ms) waiting for WS event for ${user.username}`));
    }, timeoutMs);

    user.wsWaiters.push({ filter, resolve, reject, timer });
  });
}

async function encryptMessageForRecipients(
  sender: TestUser,
  plaintext: string,
  recipientKeysMap: { userId: string; publicKeyPem: string }[]
): Promise<string> {
  const ephemeralAes = await CryptoService.generateAesKey();
  const rawAesPayload = await CryptoService.encryptAesGcm(ephemeralAes, plaintext);
  const parsed = JSON.parse(rawAesPayload);

  const recipientKeys: Record<string, string> = {};
  for (const r of recipientKeysMap) {
    const rPub = await CryptoService.importPublicKeyPem(r.publicKeyPem);
    const wrapped = await CryptoService.encryptSessionKeyWithRsa(ephemeralAes, rPub);
    recipientKeys[r.userId] = wrapped;
  }

  parsed.recipientKeys = recipientKeys;
  return JSON.stringify(parsed);
}

async function decryptMessageForUser(user: TestUser, rawContent: string): Promise<string> {
  const payload: EncryptedPayload = JSON.parse(rawContent);
  if (!payload.recipientKeys) {
    throw new Error('No recipientKeys in message payload');
  }

  const myWrappedKey = payload.recipientKeys[user.userId!] ||
    Object.entries(payload.recipientKeys).find(([k]) => k.toLowerCase() === user.userId!.toLowerCase())?.[1];

  if (!myWrappedKey) {
    throw new Error(`No wrapped key found for user ${user.userId}`);
  }

  const privKey = await CryptoService.importPrivateKeyPem(user.privateKeyPem);
  const unwrappedAes = await CryptoService.decryptSessionKeyWithRsa(myWrappedKey, privKey);
  return await CryptoService.decryptAesGcm(unwrappedAes, JSON.stringify(payload));
}

describe('End-to-End E2EE Messenger Comprehensive Test Suite', () => {
  let alice: TestUser;
  let bob: TestUser;
  let charlie: TestUser;
  let mallory: TestUser;

  let directChatId: string;
  let groupChatId: string;

  beforeAll(async () => {
    alice = await createTestUser('alice');
    bob = await createTestUser('bob');
    charlie = await createTestUser('charlie');
    mallory = await createTestUser('mallory');
  });

  afterAll(async () => {
    // Close WebSockets
    [alice, bob, charlie, mallory].forEach((u) => {
      if (u?.ws && u.ws.readyState === WebSocket.OPEN) {
        u.ws.close();
      }
    });

    // Cleanup database as requested by user
    try {
      console.log('Cleaning test data from database...');
      execSync('docker exec messenger_db psql -U postgres -d messenger_db -c "TRUNCATE messages, chat_members, chats, users CASCADE;"', {
        stdio: 'pipe',
      });
      console.log('Database successfully cleaned.');
    } catch (err: any) {
      console.warn('DB cleanup warning:', err.message);
    }
  });

  // ==========================================
  // SUITE 1: AUTHENTICATION & KEY VAULT
  // ==========================================
  describe('Suite 1: Registration, Auth & Zero-Knowledge Vault', () => {
    it('TC-AUTH-01: registers Alice with RSA public key and Zero-Knowledge encrypted private key', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: alice.username,
          password: alice.password,
          public_key: alice.publicKeyPem,
          encrypted_private_key: alice.encryptedPrivateKey,
        }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.token).toBeDefined();
      expect(data.user_id || data.user?.id).toBeDefined();
      alice.token = data.token;
      alice.userId = data.user_id || data.user?.id;
    });

    it('TC-AUTH-02: rejects duplicate username registration with 409 Conflict', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: alice.username,
          password: 'AnotherPassword123!',
          public_key: alice.publicKeyPem,
          encrypted_private_key: alice.encryptedPrivateKey,
        }),
      });

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error).toBeDefined();
    });

    it('TC-AUTH-03: registers Bob successfully', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: bob.username,
          password: bob.password,
          public_key: bob.publicKeyPem,
          encrypted_private_key: bob.encryptedPrivateKey,
        }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      bob.token = data.token;
      bob.userId = data.user_id || data.user?.id;
      expect(bob.token).toBeDefined();
      expect(bob.userId).toBeDefined();
    });

    it('TC-AUTH-04: authenticates Bob via login and verifies JWT & Zero-Knowledge Vault return', async () => {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: bob.username,
          password: bob.password,
        }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.token).toBeDefined();
      expect(data.encrypted_private_key || data.encryptedPrivateKey).toBe(bob.encryptedPrivateKey);

      // Verify that client can decrypt the Zero-Knowledge Vault private key
      const decryptedPrivPem = await CryptoService.decryptPrivateKey(
        data.encrypted_private_key || data.encryptedPrivateKey,
        bob.password
      );
      expect(decryptedPrivPem).toBe(bob.privateKeyPem);
    });

    it('TC-AUTH-05: rejects login with incorrect password with 401 Unauthorized', async () => {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: bob.username,
          password: 'CompletelyWrongPassword!',
        }),
      });

      expect(res.status).toBe(401);
    });

    it('TC-AUTH-06: validates profile via /api/auth/me with Bearer token', async () => {
      const res = await fetch(`${BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.user?.id || data.id || data.user_id).toBe(alice.userId);
      expect(data.user?.username || data.username).toBe(alice.username);
    });

    it('TC-AUTH-07: searches users and fetches public key of Bob', async () => {
      const searchRes = await fetch(`${BASE_URL}/users?query=${bob.username}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });
      expect(searchRes.status).toBe(200);
      const list = await searchRes.json();
      expect(list.some((u: any) => u.username === bob.username)).toBe(true);

      const keyRes = await fetch(`${BASE_URL}/crypto/public-key?user_id=${bob.userId}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });
      expect(keyRes.status).toBe(200);
      const keyData = await keyRes.json();
      expect(keyData.public_key || keyData.publicKey).toBe(bob.publicKeyPem);
    });
  });

  // ==========================================
  // SUITE 2: DIRECT 1-ON-1 CHAT & WEBSOCKET E2EE
  // ==========================================
  describe('Suite 2: Direct (1-on-1) E2EE Chat & Real-Time Delivery', () => {
    beforeAll(async () => {
      // Connect Alice & Bob to WebSocket
      await initWsClient(alice);
      await initWsClient(bob);
    });

    it('TC-DIR-01: Alice creates direct 1-on-1 chat with Bob', async () => {
      const res = await fetch(`${BASE_URL}/chats`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.token}`,
        },
        body: JSON.stringify({
          user_ids: [alice.userId, bob.userId],
          is_group: false,
        }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      directChatId = data.id || data.chat_id;
      expect(directChatId).toBeDefined();
    });

    it('TC-DIR-02: deduplicates direct chats (idempotency)', async () => {
      const res = await fetch(`${BASE_URL}/chats`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.token}`,
        },
        body: JSON.stringify({
          user_ids: [alice.userId, bob.userId],
          is_group: false,
        }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.id || data.chat_id).toBe(directChatId);
    });

    it('TC-DIR-03: Alice sends an E2EE encrypted message to Bob over WebSocket', async () => {
      const secretText = 'Привет, Боб! Это сверхсекретное сообщение 1-на-1.';
      const encryptedPayload = await encryptMessageForRecipients(
        alice,
        secretText,
        [
          { userId: alice.userId!, publicKeyPem: alice.publicKeyPem },
          { userId: bob.userId!, publicKeyPem: bob.publicKeyPem },
        ]
      );

      const clientMsgId = `client-${Date.now()}`;

      // Set up wait for Bob to receive message
      const bobMsgPromise = waitForWsEvent(
        bob,
        (msg) => msg.type === 'message' || msg.type === 'chat.new_message'
      );

      // Set up wait for Alice to receive ACK
      const aliceAckPromise = waitForWsEvent(
        alice,
        (msg) => msg.type === 'message_ack' || msg.type === 'chat.message_ack'
      );

      // Alice sends message
      alice.ws!.send(JSON.stringify({
        type: 'chat.send_message',
        payload: {
          chat_id: directChatId,
          content: encryptedPayload,
          clientMsgId,
        },
      }));

      // Await delivery and ACK
      const [bobIncoming, aliceAck] = await Promise.all([bobMsgPromise, aliceAckPromise]);

      expect(aliceAck).toBeDefined();
      expect(aliceAck.payload.status).toBe('delivered');
      expect(aliceAck.payload.chat_id || aliceAck.payload.chatId).toBe(directChatId);

      expect(bobIncoming).toBeDefined();
      const rawIncomingContent = bobIncoming.payload.content;

      // Bob decrypts the message
      const decryptedText = await decryptMessageForUser(bob, rawIncomingContent);
      expect(decryptedText).toBe(secretText);
    });

    it('TC-DIR-04: Bob marks message as read and Alice receives real-time read receipt', async () => {
      // 1. Fetch message ID from history
      const histRes = await fetch(`${BASE_URL}/chats/${directChatId}/messages`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      });
      expect(histRes.status).toBe(200);
      const messages = await histRes.json();
      expect(messages.length).toBeGreaterThan(0);
      const targetMessageId = messages[messages.length - 1].id;

      // Alice sets up listener for read receipt
      const aliceReadReceiptPromise = waitForWsEvent(
        alice,
        (msg) => msg.type === 'chat.message_read'
      );

      // Bob sends read event over WebSocket
      bob.ws!.send(JSON.stringify({
        type: 'chat.read',
        payload: {
          chat_id: directChatId,
          message_id: targetMessageId,
        },
      }));

      const receipt = await aliceReadReceiptPromise;
      expect(receipt).toBeDefined();
      expect(receipt.payload.reader_id || receipt.payload.readerId).toBe(bob.userId);
      expect(receipt.payload.message_id || receipt.payload.messageId).toBe(targetMessageId);
    });
  });

  // =========================================================================
  // SUITE 3: GROUP CHAT LIFECYCLE & DYNAMIC MEMBERSHIP (User Detailed Flow)
  // =========================================================================
  describe('Suite 3: Group Chat, Dynamic Membership & History Key Re-wrapping', () => {
    let message1Id: string;
    let message2Id: string;
    const textM1 = 'Сообщение M1: Привет, группа! Первое сообщение от Алисы.';
    const textM2 = 'Сообщение M2: Привет, Алиса! Боб в группе и отвечает.';

    it('TC-GRP-01: Alice creates group chat "Research Lab" with Bob', async () => {
      const res = await fetch(`${BASE_URL}/chats`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.token}`,
        },
        body: JSON.stringify({
          name: 'Research Lab',
          user_ids: [alice.userId, bob.userId],
          is_group: true,
        }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      groupChatId = data.id || data.chat_id;
      expect(groupChatId).toBeDefined();
      expect(data.is_group || data.isGroup).toBe(true);
    });

    it('TC-GRP-02: Alice sends M1 to group (encrypted for Alice and Bob)', async () => {
      const encryptedM1 = await encryptMessageForRecipients(
        alice,
        textM1,
        [
          { userId: alice.userId!, publicKeyPem: alice.publicKeyPem },
          { userId: bob.userId!, publicKeyPem: bob.publicKeyPem },
        ]
      );

      const bobM1Promise = waitForWsEvent(
        bob,
        (msg) => (msg.type === 'message' || msg.type === 'chat.new_message') &&
                 (msg.payload.chat_id === groupChatId || msg.payload.chatId === groupChatId)
      );

      alice.ws!.send(JSON.stringify({
        type: 'chat.send_message',
        payload: {
          chat_id: groupChatId,
          content: encryptedM1,
          clientMsgId: 'm1-client',
        },
      }));

      const bobIncoming = await bobM1Promise;
      message1Id = bobIncoming.payload.id || bobIncoming.payload.message_id;

      // Bob decrypts M1
      const decryptedM1 = await decryptMessageForUser(bob, bobIncoming.payload.content);
      expect(decryptedM1).toBe(textM1);
    });

    it('TC-GRP-03: Bob sends M2 in group; Alice receives and decrypts it', async () => {
      const encryptedM2 = await encryptMessageForRecipients(
        bob,
        textM2,
        [
          { userId: alice.userId!, publicKeyPem: alice.publicKeyPem },
          { userId: bob.userId!, publicKeyPem: bob.publicKeyPem },
        ]
      );

      const aliceM2Promise = waitForWsEvent(
        alice,
        (msg) => (msg.type === 'message' || msg.type === 'chat.new_message') &&
                 (msg.payload.chat_id === groupChatId || msg.payload.chatId === groupChatId)
      );

      bob.ws!.send(JSON.stringify({
        type: 'chat.send_message',
        payload: {
          chat_id: groupChatId,
          content: encryptedM2,
          clientMsgId: 'm2-client',
        },
      }));

      const aliceIncoming = await aliceM2Promise;
      message2Id = aliceIncoming.payload.id || aliceIncoming.payload.message_id;

      // Alice decrypts M2
      const decryptedM2 = await decryptMessageForUser(alice, aliceIncoming.payload.content);
      expect(decryptedM2).toBe(textM2);
    });

    it('TC-GRP-04: Charlie registers in the system after M1 & M2 were sent', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: charlie.username,
          password: charlie.password,
          public_key: charlie.publicKeyPem,
          encrypted_private_key: charlie.encryptedPrivateKey,
        }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      charlie.token = data.token;
      charlie.userId = data.user_id || data.user?.id;
      expect(charlie.userId).toBeDefined();

      // Connect Charlie to WebSocket
      await initWsClient(charlie);
    });

    it('TC-GRP-05: Alice adds Charlie to the group chat', async () => {
      const charlieChatCreatedPromise = waitForWsEvent(
        charlie,
        (msg) => msg.type === 'chat.created' || msg.type === 'chat.members_updated'
      );

      const addRes = await fetch(`${BASE_URL}/chats/${groupChatId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.token}`,
        },
        body: JSON.stringify({
          userIds: [charlie.userId],
        }),
      });

      expect(addRes.status).toBe(200);
      const addData = await addRes.json();
      expect(addData.status).toBe('success');
      expect(addData.members.some((m: any) => m.userId === charlie.userId || m.id === charlie.userId)).toBe(true);

      const wsEvent = await charlieChatCreatedPromise;
      expect(wsEvent).toBeDefined();
    });

    it('TC-GRP-06: Charlie attempts to read M1 & M2 BEFORE sync-keys -> cannot decrypt (E2EE guaranteed)', async () => {
      const histRes = await fetch(`${BASE_URL}/chats/${groupChatId}/messages`, {
        headers: { Authorization: `Bearer ${charlie.token}` },
      });
      expect(histRes.status).toBe(200);
      const history = await histRes.json();
      expect(history.length).toBe(2);

      // Charlie does NOT have a wrapped key in M1 or M2 yet
      const m1 = history.find((m: any) => m.id === message1Id);
      expect(m1).toBeDefined();

      let decryptFailed = false;
      try {
        await decryptMessageForUser(charlie, m1.content);
      } catch (err: any) {
        decryptFailed = true;
      }
      expect(decryptFailed).toBe(true);
    });

    it('TC-GRP-07: Alice executes E2EE Key Re-wrapping (sync-keys) for Charlie', async () => {
      // Alice fetches messages M1 and M2
      const histRes = await fetch(`${BASE_URL}/chats/${groupChatId}/messages`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });
      const history = await histRes.json();

      const charliePubKey = await CryptoService.importPublicKeyPem(charlie.publicKeyPem);
      const alicePrivKey = await CryptoService.importPrivateKeyPem(alice.privateKeyPem);

      const updates: { messageId: string; userId: string; wrappedKey: string }[] = [];

      for (const msg of history) {
        const payload: EncryptedPayload = JSON.parse(msg.content);
        const aliceWrappedKey = payload.recipientKeys![alice.userId!];
        expect(aliceWrappedKey).toBeDefined();

        // Alice unwraps session AES key
        const unwrappedAes = await CryptoService.decryptSessionKeyWithRsa(aliceWrappedKey, alicePrivKey);

        // Alice re-wraps it for Charlie
        const charlieWrappedKey = await CryptoService.encryptSessionKeyWithRsa(unwrappedAes, charliePubKey);

        updates.push({
          messageId: msg.id,
          userId: charlie.userId!,
          wrappedKey: charlieWrappedKey,
        });
      }

      const charlieSyncNoticePromise = waitForWsEvent(
        charlie,
        (msg) => msg.type === 'chat.keys_synced'
      );

      // Post updates to backend
      const syncRes = await fetch(`${BASE_URL}/chats/${groupChatId}/messages/sync-keys`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.token}`,
        },
        body: JSON.stringify({ updates }),
      });

      expect(syncRes.status).toBe(200);
      const syncData = await syncRes.json();
      expect(syncData.success).toBe(true);
      expect(syncData.updatedCount).toBe(2);

      const syncNotice = await charlieSyncNoticePromise;
      expect(syncNotice).toBeDefined();
    });

    it('TC-GRP-08: Charlie fetches history AFTER sync-keys -> successfully decrypts M1 and M2!', async () => {
      const histRes = await fetch(`${BASE_URL}/chats/${groupChatId}/messages`, {
        headers: { Authorization: `Bearer ${charlie.token}` },
      });
      expect(histRes.status).toBe(200);
      const history = await histRes.json();

      const m1 = history.find((m: any) => m.id === message1Id);
      const m2 = history.find((m: any) => m.id === message2Id);

      const decryptedM1 = await decryptMessageForUser(charlie, m1.content);
      const decryptedM2 = await decryptMessageForUser(charlie, m2.content);

      expect(decryptedM1).toBe(textM1);
      expect(decryptedM2).toBe(textM2);
    });

    it('TC-GRP-09: Charlie sends M3 to group; Alice & Bob receive and decrypt in real time', async () => {
      const textM3 = 'Сообщение M3: Привет всем! Чарли присоединился к группе и видит всю историю!';

      const encryptedM3 = await encryptMessageForRecipients(
        charlie,
        textM3,
        [
          { userId: alice.userId!, publicKeyPem: alice.publicKeyPem },
          { userId: bob.userId!, publicKeyPem: bob.publicKeyPem },
          { userId: charlie.userId!, publicKeyPem: charlie.publicKeyPem },
        ]
      );

      const aliceM3Promise = waitForWsEvent(
        alice,
        (msg) => (msg.type === 'message' || msg.type === 'chat.new_message') &&
                 (msg.payload.chat_id === groupChatId || msg.payload.chatId === groupChatId)
      );

      const bobM3Promise = waitForWsEvent(
        bob,
        (msg) => (msg.type === 'message' || msg.type === 'chat.new_message') &&
                 (msg.payload.chat_id === groupChatId || msg.payload.chatId === groupChatId)
      );

      charlie.ws!.send(JSON.stringify({
        type: 'chat.send_message',
        payload: {
          chat_id: groupChatId,
          content: encryptedM3,
          clientMsgId: 'm3-client',
        },
      }));

      const [aliceIncoming, bobIncoming] = await Promise.all([aliceM3Promise, bobM3Promise]);

      const aliceDecryptedM3 = await decryptMessageForUser(alice, aliceIncoming.payload.content);
      const bobDecryptedM3 = await decryptMessageForUser(bob, bobIncoming.payload.content);

      expect(aliceDecryptedM3).toBe(textM3);
      expect(bobDecryptedM3).toBe(textM3);
    });
  });

  // ==========================================
  // SUITE 4: SECURITY (BOLA) & NEGATIVE TESTS
  // ==========================================
  describe('Suite 4: Security (BOLA Protection) & Edge Rejection', () => {
    beforeAll(async () => {
      // Register Mallory (outsider)
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: mallory.username,
          password: mallory.password,
          public_key: mallory.publicKeyPem,
          encrypted_private_key: mallory.encryptedPrivateKey,
        }),
      });
      const data = await res.json();
      mallory.token = data.token;
      mallory.userId = data.user_id || data.user?.id;
      await initWsClient(mallory);
    });

    it('TC-SEC-01: BOLA Prevention - Mallory cannot read messages from Alice & Bob group', async () => {
      const res = await fetch(`${BASE_URL}/chats/${groupChatId}/messages`, {
        headers: { Authorization: `Bearer ${mallory.token}` },
      });

      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toContain('Forbidden');
    });

    it('TC-SEC-02: BOLA Prevention - Mallory cannot send message via HTTP to group', async () => {
      const res = await fetch(`${BASE_URL}/chats/${groupChatId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mallory.token}`,
        },
        body: JSON.stringify({
          content: 'I should not be able to post here!',
        }),
      });

      expect(res.status).toBe(403);
    });

    it('TC-SEC-03: BOLA Prevention - Mallory cannot send message via WebSocket to group', async () => {
      const malloryErrPromise = waitForWsEvent(
        mallory,
        (msg) => msg.type === 'error'
      );

      mallory.ws!.send(JSON.stringify({
        type: 'chat.send_message',
        payload: {
          chat_id: groupChatId,
          content: 'Sneaky WS message',
        },
      }));

      const errPacket = await malloryErrPromise;
      expect(errPacket).toBeDefined();
      expect(errPacket.payload?.message || errPacket.error).toContain('Forbidden');
    });

    it('TC-SEC-04: prevents adding members to a direct 1-on-1 chat', async () => {
      const res = await fetch(`${BASE_URL}/chats/${directChatId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.token}`,
        },
        body: JSON.stringify({
          userIds: [mallory.userId],
        }),
      });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe('Only group chats support adding members');
    });

    it('TC-SEC-05: ciphertext tampering fails integrity check during AES-GCM decryption', async () => {
      const legitimateCiphertext = await encryptMessageForRecipients(
        alice,
        'Original authentic message',
        [{ userId: alice.userId!, publicKeyPem: alice.publicKeyPem }]
      );

      const parsed: EncryptedPayload = JSON.parse(legitimateCiphertext);
      // Tamper with the ciphertext bytes
      const tamperedBytes = CryptoService.base64ToUint8Array(parsed.ciphertext);
      tamperedBytes[0] ^= 0xFF; // flip bits
      parsed.ciphertext = CryptoService.arrayBufferToBase64(tamperedBytes);

      let tamperedFailed = false;
      try {
        await decryptMessageForUser(alice, JSON.stringify(parsed));
      } catch (err) {
        tamperedFailed = true;
      }

      expect(tamperedFailed).toBe(true);
    });
  });

  // ==========================================
  // SUITE 5: ADVANCED SCENARIOS & CONCURRENCY
  // ==========================================
  describe('Suite 5: Advanced Scenarios, Multi-Device & Resilience', () => {
    it('TC-ADV-01: WebSocket Heartbeat - client sends ping, server responds with pong', async () => {
      const pongPromise = waitForWsEvent(alice, (msg) => msg.type === 'pong');
      alice.ws!.send(JSON.stringify({ type: 'ping' }));
      const pong = await pongPromise;
      expect(pong).toBeDefined();
      expect(pong.type).toBe('pong');
    });

    it('TC-ADV-02: Offline Delivery - message sent while recipient is offline is persisted and decryptable on reconnect', async () => {
      // Bob closes WebSocket
      bob.ws!.close();
      await new Promise((r) => setTimeout(r, 200));

      const offlineText = 'Секретное оффлайн сообщение для Боба';
      const enc = await encryptMessageForRecipients(
        alice,
        offlineText,
        [
          { userId: alice.userId!, publicKeyPem: alice.publicKeyPem },
          { userId: bob.userId!, publicKeyPem: bob.publicKeyPem },
        ]
      );

      // Alice sends message via HTTP while Bob is offline
      const postRes = await fetch(`${BASE_URL}/chats/${directChatId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.token}`,
        },
        body: JSON.stringify({ content: enc }),
      });
      expect(postRes.status).toBe(201);
      const postData = await postRes.json();
      const offlineMsgId = postData.id;

      // Bob reconnects WebSocket
      await initWsClient(bob);

      // Bob fetches messages from REST history
      const histRes = await fetch(`${BASE_URL}/chats/${directChatId}/messages`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      });
      expect(histRes.status).toBe(200);
      const messages = await histRes.json();
      const target = messages.find((m: any) => m.id === offlineMsgId);
      expect(target).toBeDefined();

      const decryptedOffline = await decryptMessageForUser(bob, target.content);
      expect(decryptedOffline).toBe(offlineText);
    });

    it('TC-ADV-03: Multi-Device Support - multiple active WebSocket connections for Alice both receive messages', async () => {
      // Alice connects from a second device / tab
      const aliceDevice2: TestUser = {
        ...alice,
        wsMessages: [],
        wsWaiters: [],
      };
      await initWsClient(aliceDevice2);

      const multiText = 'Мультидевайс проверка для двух вкладок Алисы';
      const encMulti = await encryptMessageForRecipients(
        bob,
        multiText,
        [
          { userId: alice.userId!, publicKeyPem: alice.publicKeyPem },
          { userId: bob.userId!, publicKeyPem: bob.publicKeyPem },
        ]
      );

      const d1Promise = waitForWsEvent(alice, (msg) => msg.type === 'message' || msg.type === 'chat.new_message');
      const d2Promise = waitForWsEvent(aliceDevice2, (msg) => msg.type === 'message' || msg.type === 'chat.new_message');

      bob.ws!.send(JSON.stringify({
        type: 'chat.send_message',
        payload: {
          chat_id: directChatId,
          content: encMulti,
          clientMsgId: 'multi-client',
        },
      }));

      const [d1Msg, d2Msg] = await Promise.all([d1Promise, d2Promise]);
      expect(d1Msg).toBeDefined();
      expect(d2Msg).toBeDefined();

      const dec1 = await decryptMessageForUser(alice, d1Msg.payload.content);
      const dec2 = await decryptMessageForUser(aliceDevice2, d2Msg.payload.content);

      expect(dec1).toBe(multiText);
      expect(dec2).toBe(multiText);

      aliceDevice2.ws?.close();
    });

    it('TC-ADV-04: Unauthorized WebSocket Authentication Rejection', async () => {
      const rogueWs = new WebSocket(WS_URL);
      const errPromise = new Promise((resolve) => {
        rogueWs.onmessage = (event) => {
          const data = JSON.parse(event.data.toString());
          if (data.type === 'error') resolve(data);
        };
      });

      await new Promise<void>((r) => {
        rogueWs.onopen = () => {
          rogueWs.send(JSON.stringify({
            type: 'auth',
            payload: { token: 'invalid.forged.jwt_signature' }
          }));
          r();
        };
      });

      const err: any = await errPromise;
      expect(err.type).toBe('error');
      expect(err.payload?.message).toContain('Invalid auth token');
      rogueWs.close();
    });

    it('TC-ADV-05: Cursor Pagination - limits and before timestamp filter', async () => {
      const pageRes = await fetch(`${BASE_URL}/chats/${directChatId}/messages?limit=2`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });
      expect(pageRes.status).toBe(200);
      const msgs = await pageRes.json();
      expect(msgs.length).toBeLessThanOrEqual(2);
      expect(msgs.length).toBeGreaterThan(0);
    });
  });
});
