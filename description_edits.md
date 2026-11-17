# Журнал изменений и архитектурных доработок (Changelog & Architecture Edits)

Данный документ предназначен для разработчиков проекта **Messenger**. В нём фиксируются все изменения, архитектурные улучшения и новые компоненты, добавленные в кодовую базу в процессе модернизации и вывода проекта на Production-Ready уровень.

Документ ведётся последовательно по этапам (фазам). При внесении последующих изменений дополняйте соответствующие разделы ниже.

---

## Оглавление

1. [Общая структура проекта](#общая-структура-проекта)
2. [Фаза 1: Устранение критических уязвимостей безопасности (Security Hardening & E2EE)](#фаза-1-устранение-критических-уязвимостей-безопасности-security-hardening--e2ee)
   - [1.1. Backend: Реальный RFC 7519 HMAC-SHA256 JWT](#11-backend-реальный-rfc-7519-hmac-sha256-jwt)
   - [1.2. Backend: Устранение BOLA / IDOR в REST API сообщений](#12-backend-устранение-bola--idor-в-rest-api-сообщений)
   - [1.3. Backend: Аутентификация и разграничение доступа в WebSocket](#13-backend-аутентификация-и-разграничение-доступа-в-websocket)
   - [1.4. Frontend: Многопользовательское E2EE-шифрование в групповых чатах](#14-frontend-многопользовательское-e2ee-шифрование-в-групповых-чатах)
   - [1.5. Backend Tests: Комплексные тесты криптографии и JWT](#15-backend-tests-комплексные-тесты-криптографии-и-jwt)
3. [Сводная таблица измененных файлов](#сводная-таблица-измененных-файлов)
4. [Инструкции по сборке и запуску тестов](#инструкции-по-сборке-и-запуску-тестов)

---

## Общая структура проекта

- **`backend/`** — Серверная часть на C++ (Crow, libpqxx, OpenSSL, nlohmann/json).
  - `src/config/` — Конфигурация приложения и переменных окружения.
  - `src/logger/` — Подсистема логирования.
  - `src/repository/` — Слой прямого доступа к PostgreSQL (raw SQL / транзакции).
  - `src/security/` — Криптография, управление ключами, хеширование паролей, JWT.
  - `src/service/` — Бизнес-логика (Auth, Chat, User).
  - `src/transport/http/` — REST API эндпоинты (Crow handlers & router).
  - `src/transport/ws/` — WebSocket хаб и обработчики реального времени.
  - `tests/` — Модульные и интеграционные тесты.
- **`frontend/`** — Клиентское SPA на React 18, TypeScript, Vite, Tailwind CSS.
  - `src/api/` — Клиенты REST API и WebSocket.
  - `src/contexts/` — React контексты (AuthContext, ChatContext).
  - `src/security/` — Web Crypto API (E2EE: RSA-OAEP + AES-GCM).
  - `src/types/` — Интерфейсы и типы TypeScript.
  - `tests/` — Тесты компонентов и криптографических хуков (Vitest).

---

## Фаза 1: Устранение критических уязвимостей безопасности (Security Hardening & E2EE)

### 1.1. Backend: Реальный RFC 7519 HMAC-SHA256 JWT

#### Проблема (До изменений)
Методы `security::CryptoService::generateToken` и `verifyToken` представляли собой небезопасные заглушки:
- Токен собирался конкатенацией строк: `"eyJhbGciOiJIUzI1NiJ9." + userId + ".signature_hash"` без криптографической подписи.
- Метод `verifyToken` выполнял простой `substr`, извлекая `userId` из строки без валидации подписи и без проверки срока жизни токена (`exp`).
- **Уязвимость:** Любой злоумышленник мог отправить произвольный `userId` в токене и полностью захватить аккаунт любого пользователя.

#### Что сделано (После изменений)
- **Файлы:**
  - `backend/src/security/crypto/crypto_service.h`
  - `backend/src/security/crypto/crypto_service.cpp`
- **Реализация:**
  1. Реализован вспомогательный анонимный неймспейс с функциями:
     - `base64Encode`, `base64UrlEncode`, `base64UrlDecode` (кодирование/декодирование без паддинга `=` по RFC 7515).
     - `hmacSha256` через OpenSSL `EVP_sha256()` и `HMAC()`.
  2. `generateToken(userId, customSecret, expiresInSeconds)`:
     - Формирует валидный заголовок: `{"alg": "HS256", "typ": "JWT"}`.
     - Формирует Payload: `{"sub": userId, "iat": now, "exp": now + duration}`.
     - Подписывает строку `header_b64 + "." + payload_b64` секретным ключом из конфигурации (`GetConfig().security.jwt_secret`).
  3. `verifyToken(token, customSecret)`:
     - Проверяет структуру токена (ровно 3 сегмента, разделённые точками).
     - Вычисляет ожидаемую подпись HMAC-SHA256.
     - Выполняет сравнение подписей в **константное время** с помощью `CRYPTO_memcmp` (защита от атак по времени — *timing attacks*).
     - Декодирует JSON-пейлоад и проверяет срок жизни: если `exp < now`, токен отклоняется.
     - Возвращает `sub` (`userId`) только при успешной валидации всех проверок.

---

### 1.2. Backend: Устранение BOLA / IDOR в REST API сообщений

#### Проблема (До изменений)
В обработчике `backend/src/transport/http/handlers/chat/chat_handler.cpp`:
- Эндпоинт `GET /api/chats/<string>/messages` возвращал историю любого чата без проверки авторизации вызывающего и без проверки его участия в чате.
- Эндпоинт `POST /api/chats/<string>/messages` сохранял сообщение в любой чат без проверки авторизации.
- **Уязвимость:** BOLA / Broken Object Level Authorization (OWASP API Security Top 10 #1). Любой сторонний пользователь мог читать переписку чужих чатов и отправлять туда сообщения.

#### Что сделано (После изменений)
- **Файлы:**
  - `backend/src/service/chat/chat_service.h`
  - `backend/src/service/chat/chat_service.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
- **Реализация:**
  1. В `ChatService` добавлен метод `isUserInChat(chatId, userId)`, делегирующий вызов в `chatRepo_.isMember(chatId, userId)`.
  2. В `GET /api/chats/<id>/messages`:
     - Добавлено извлечение и валидация Bearer-токена из заголовка `Authorization` через `getUserIdFromAuthHeader(req)`.
     - При отсутствии/невалидности токена возвращается `401 Unauthorized`.
     - Добавлена проверка `!chatService.isUserInChat(chatId, currentUserId)`. При отсутствии доступа возвращается `403 Forbidden: not a chat member`.
  3. В `POST /api/chats/<id>/messages`:
     - Добавлена проверка Bearer-токена (возврат `401 Unauthorized`).
     - Добавлена проверка членства в чате (возврат `403 Forbidden: not a chat member`).

---

### 1.3. Backend: Аутентификация и разграничение доступа в WebSocket

#### Проблема (До изменений)
В обработчике `backend/src/transport/ws/handlers/ws_message_handler.cpp`:
- Сообщения типов `chat.send_message` и `message` обрабатывались даже в том случае, если WebSocket-клиент не передал токен авторизации (переменная `senderUserId` оставалась пустой строкой, и сообщение сохранялось с пустым отправителем).
- Отсутствовала проверка членства отправителя в чате `chatId`. Злоумышленник мог транслировать сообщения в любой чужой WebSocket-канал.

#### Что сделано (После изменений)
- **Файлы:**
  - `backend/src/transport/ws/handlers/ws_message_handler.cpp`
- **Реализация:**
  1. Добавлена строгая проверка авторизации: если `senderUserId.empty()`, клиенту отправляется сообщение об ошибке `{"type": "error", "payload": {"message": "Unauthorized: please authenticate with valid token first"}}` и обработка прерывается.
  2. Добавлена проверка на пустоту `chatId`.
  3. Добавлена проверка участия пользователя в целевом чате через `chatRepo_->isMember(chatId, senderUserId)`. Если пользователь не состоит в чате, сообщение логируется с предупреждением и клиенту возвращается `{"type": "error", "payload": {"message": "Forbidden: you are not a member of this chat"}}`.

---

### 1.4. Frontend: Многопользовательское E2EE-шифрование в групповых чатах

#### Проблема (До изменений)
Клиентский E2EE-механизм поддерживал гибридное шифрование (RSA-OAEP + AES-256-GCM) исключительно для диалогов 1-на-1 (с одним получателем через поля `wrappedKey` и `senderWrappedKey`).
- При попытке отправить сообщение в группу E2EE не могло упаковать ключ под несколько открытых ключей разных участников.
- Сообщения групп отправлялись либо незашифрованными, либо падали в ошибку расшифровки у других собеседников.

#### Что сделано (После изменений)
- **Файлы:**
  - `frontend/src/types/message.ts`
  - `frontend/src/contexts/ChatContext.tsx`
- **Реализация:**
  1. В интерфейс `EncryptedPayload` добавлено поле:
     ```typescript
     export interface EncryptedPayload {
       // ...
       recipientKeys?: Record<string, string>; // userId -> base64 RSA-wrapped AES key
     }
     ```
  2. В `ChatContext.tsx` в функции `encryptMessage`:
     - Добавлена ветка для групповых чатов (`targetChat.isGroup && !isSaved`).
     - Генерируется одноразовый эфемерный AES-GCM ключ для каждого сообщения.
     - Сообщение шифруется этим ключом.
     - Для каждого участника группы (`targetChat.members`) извлекается его открытый RSA-ключ (если отсутствует в кеше — подгружается через `api.getUserPublicKey(member.id)`).
     - Эфемерный AES-ключ шифруется открытым RSA-ключом каждого участника и самого отправителя:
       `recipientKeys[member.id] = encryptSessionKeyWithRsa(...)`.
     - Формируется итоговый JSON `EncryptedPayload`, содержащий шифротекст, IV, тег и словарь `recipientKeys`.
  3. В `ChatContext.tsx` в функции `decryptMessage`:
     - Добавлена проверка наличия `payload.recipientKeys`.
     - Если текущий пользователь присутствует в словаре `recipientKeys[user.id]`, его приватным RSA-ключом расшифровывается сессионный AES-ключ.
     - Этим AES-ключом успешно расшифровывается тело сообщения.

---

### 1.5. Backend Tests: Комплексные тесты криптографии и JWT

#### Что сделано
- **Файл:** `backend/tests/crypto/test_crypto.cpp`
- **Покрытие тестами:**
  1. `TestPasswordHashingAndVerification`:
     - Проверка успешного хеширования пароля через OpenSSL PBKDF2 (HMAC-SHA256).
     - Проверка валидации корректного пароля.
     - Проверка отклонения некорректного пароля.
     - Проверка уникальности соли (одинаковый пароль генерирует разные хеши).
  2. `TestJwtGenerationAndVerification`:
     - Проверка генерации и валидации корректного JWT токена.
     - Проверка соответствия извлеченного `sub` исходному `userId`.
  3. `TestJwtTampering`:
     - Проверка отклонения токена при подделке заголовка.
     - Проверка отклонения токена при подделке полезной нагрузки (`payload`).
     - Проверка отклонения токена при подмене подписи.
     - Проверка отклонения при неверном секретном ключе.
  4. `TestJwtExpiration`:
     - Проверка отклонения токена с истекшим сроком жизни (`exp`).

---

## Сводная таблица измененных файлов

| Файл | Компонент | Тип изменения | Описание |
|---|---|---|---|
| `backend/src/security/crypto/crypto_service.h` | Backend / Crypto | Модификация | Сигнатуры `generateToken` и `verifyToken` расширены параметрами секретного ключа и времени жизни. |
| `backend/src/security/crypto/crypto_service.cpp` | Backend / Crypto | Модификация | Полноценная реализация RFC 7519 JWT (HS256) через OpenSSL, Base64Url и константное сравнение `CRYPTO_memcmp`. |
| `backend/src/service/chat/chat_service.h` | Backend / Service | Модификация | Добавлен метод проверки участия пользователя в чате: `isUserInChat`. |
| `backend/src/service/chat/chat_service.cpp` | Backend / Service | Модификация | Реализован `isUserInChat`, вызывающий `chatRepo_.isMember`. |
| `backend/src/transport/http/handlers/chat/chat_handler.cpp` | Backend / HTTP | Модификация | Добавлена аутентификация Bearer-токена и авторизация участников чата (401/403) для `GET` и `POST /api/chats/<id>/messages`. |
| `backend/src/transport/ws/handlers/ws_message_handler.cpp` | Backend / WS | Модификация | Добавлена блокировка неавторизованных WS-сообщений и проверка членства отправителя в чате. |
| `backend/tests/crypto/test_crypto.cpp` | Backend / Tests | Новый / Добавлен | Автономный набор модульных тестов для криптографии, паролей и JWT. |
| `frontend/src/types/message.ts` | Frontend / Types | Модификация | Добавлено поле `recipientKeys?: Record<string, string>` в интерфейс `EncryptedPayload`. |
| `frontend/src/contexts/ChatContext.tsx` | Frontend / Context | Модификация | Реализована упаковка/распаковка сессионных ключей по схеме Envelope Encryption для групп. |
| `description_edits.md` | Root / Docs | Новый / Добавлен | Журнал изменений архитектуры и кодовой базы для разработчиков. |

---

## Инструкции по сборке и запуску тестов

### Сборка бэкенда (C++ / Linux / WSL / Docker)
```bash
cd backend
cmake -B build -S .
cmake --build build --target backend_server
```

### Запуск тестов криптографии бэкенда
```bash
g++ -std=c++17 backend/tests/crypto/test_crypto.cpp \
    backend/src/security/crypto/crypto_service.cpp \
    backend/src/config/config.cpp \
    backend/src/logger/logger.cpp \
    -Ibackend/src -lcrypto -lssl -lpthread -o run_test_crypto
./run_test_crypto
```

### Проверка типов и запуск тестов фронтенда
```bash
cd frontend
# Проверка отсутствия ошибок типизации TypeScript
npx tsc --noEmit

# Запуск тестов Vitest
npm test
```
