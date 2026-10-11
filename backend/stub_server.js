const http = require('http');

const PORT = process.env.SERVER_PORT || 8080;

const defaultUsers = [
  { id: 'u-1', username: 'alex_sec', isOnline: true, lastSeen: 'в сети' },
  { id: 'u-2', username: 'elena_crypto', isOnline: true, lastSeen: 'в сети' },
  { id: 'u-3', username: 'dmitry_dev', isOnline: false, lastSeen: 'был(а) недавно' },
  { id: 'u-4', username: 'anna_qa', isOnline: false, lastSeen: 'была 10 мин назад' },
];

const defaultChats = [
  {
    id: 'chat-demo-1',
    isGroup: false,
    name: 'alex_sec',
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
    members: [
      { id: 'u-current', username: 'you', isOnline: true },
      { id: 'u-1', username: 'alex_sec', isOnline: true },
    ],
    lastMessage: {
      id: 'm-1',
      chatId: 'chat-demo-1',
      senderId: 'u-1',
      senderUsername: 'alex_sec',
      content: 'Привет! Новый дизайн в стиле Telegram готов к использованию 🚀',
      createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
      isRead: true,
      status: 'read',
    },
    unreadCount: 0,
  },
  {
    id: 'chat-demo-2',
    isGroup: true,
    name: 'Команда Разработки',
    createdAt: new Date(Date.now() - 3600000 * 48).toISOString(),
    members: [
      { id: 'u-current', username: 'you', isOnline: true },
      { id: 'u-1', username: 'alex_sec', isOnline: true },
      { id: 'u-2', username: 'elena_crypto', isOnline: true },
      { id: 'u-3', username: 'dmitry_dev', isOnline: false },
    ],
    lastMessage: {
      id: 'm-2',
      chatId: 'chat-demo-2',
      senderId: 'u-2',
      senderUsername: 'elena_crypto',
      content: 'Интерфейс выглядит отлично, адаптивность работает идеально!',
      createdAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
      isRead: true,
      status: 'read',
    },
    unreadCount: 2,
  },
];

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
  });

  req.on('end', () => {
    let parsedBody = {};
    if (body) {
      try {
        parsedBody = JSON.parse(body);
      } catch (e) {}
    }

    const url = req.url || '';

    // Auth Login
    if (url.includes('/api/auth/login')) {
      const username = parsedBody.username || 'user';
      const user = {
        id: 'u-' + username,
        username,
        isOnline: true,
        createdAt: new Date().toISOString(),
        lastSeen: 'в сети',
      };
      const token = 'jwt-token-' + Buffer.from(username).toString('base64');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ user, token }));
      return;
    }

    // Auth Register
    if (url.includes('/api/auth/register')) {
      const username = parsedBody.username || 'user';
      const user = {
        id: 'u-' + username,
        username,
        isOnline: true,
        createdAt: new Date().toISOString(),
        lastSeen: 'в сети',
      };
      const token = 'jwt-token-' + Buffer.from(username).toString('base64');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ user, token }));
      return;
    }

    // Get Chats
    if (url.includes('/api/chats') && req.method === 'GET' && !url.includes('/messages')) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(defaultChats));
      return;
    }

    // Search Users
    if (url.includes('/api/users')) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(defaultUsers));
      return;
    }

    // Default response / Health
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        status: 'online',
        timestamp: new Date().toISOString(),
      })
    );
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[INFO] Messenger backend server listening on port ${PORT}`);
});
