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
3. [Фаза 2: Инфраструктура и надежность (Connection Pool, Pagination, TLS/HTTPS)](#фаза-2-инфраструктура-и-надежность-connection-pool-pagination-tlshttps)
   - [2.1. Backend: Потокобезопасный пул соединений PostgreSQL (Connection Pool)](#21-backend-потокобезопасный-пул-соединений-postgresql-connection-pool)
   - [2.2. Backend & Frontend: Курсорная пагинация сообщений (Limit + Before)](#22-backend--frontend-курсорная-пагинация-сообщений-limit--before)
   - [2.3. DevOps & Frontend: Поддержка TLS / HTTPS и WSS (Nginx + Docker)](#23-devops--frontend-поддержка-tls--https-и-wss-nginx--docker)
4. [Сводная таблица всех измененных файлов](#сводная-таблица-всех-измененных-файлов)
5. [Инструкции по сборке и запуску тестов](#инструкции-по-сборке-и-запуску-тестов)

---

## Общая структура проекта

- **`backend/`** — Серверная часть на C++ (Crow, libpqxx, OpenSSL, nlohmann/json).
  - `src/config/` — Конфигурация приложения и переменных окружения.
  - `src/logger/` — Подсистема логирования.
  - `src/repository/` — Слой прямого доступа к PostgreSQL (raw SQL / транзакции, Connection Pool).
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
  1. `TestPasswordHashingAndVerification`: проверка хеширования PBKDF2 (HMAC-SHA256), валидации паролей и уникальности соли.
  2. `TestJwtGenerationAndVerification`: проверка генерации и валидации корректного токена, извлечения `sub`.
  3. `TestJwtTampering`: проверка отклонения токена при подделке заголовка, тела, подписи или ключа.
  4. `TestJwtExpiration`: проверка отклонения токена с истекшим сроком жизни (`exp`).

---

## Фаза 2: Инфраструктура и надежность (Connection Pool, Pagination, TLS/HTTPS)

### 2.1. Backend: Потокобезопасный пул соединений PostgreSQL (Connection Pool)

#### Проблема (До изменений)
В каждом репозитории (`UserRepository`, `ChatRepository`, `MessageRepository`) каждый метод при любом вызове открывал новое прямое TCP-подключение:
```cpp
pqxx::connection conn(connStr_);
```
На каждое подключение PostgreSQL выполняет TCP handshake, согласование SSL, аутентификацию и форк отдельного процесса `postgres`. При 20–30 одновременных запросах база данных аварийно исчерпывала слоты соединений (`FATAL: remaining connection slots are reserved`).

#### Что сделано (После изменений)
- **Файлы:**
  - `backend/src/repository/connection_pool.h` (новый)
  - `backend/src/repository/connection_pool.cpp` (новый)
  - `backend/src/repository/user/user_repository.h`, `.cpp`
  - `backend/src/repository/chat/chat_repository.h`, `.cpp`
  - `backend/src/repository/message/message_repository.h`, `.cpp`
  - `backend/src/main.cpp`
- **Реализация:**
  1. Создан класс `database::ConnectionPool`:
     - Управляет очередью открытых подключений `std::queue<std::unique_ptr<pqxx::connection>>`.
     - Синхронизация потоков через `std::mutex` и `std::condition_variable`.
     - Реализован RAII-дескриптор `ConnectionHandle`:
       - При вызове `pool.acquire()` забирает свободное подключение из очереди (или создает новое до лимита `poolSize`).
       - Проверяет живость подключения `conn->is_open()` (при разрыве автоматически переподключается).
       - Если все слоты заняты, ожидает освобождения с таймаутом 10 секунд (защита от взаимных блокировок).
       - При выходе `ConnectionHandle` из области видимости (деструктор) подключение автоматически возвращается в пул и будит ожидающие потоки через `cv_.notify_one()`.
  2. Все репозитории обновлены:
     - Принимают ссылку `ConnectionPool&` (с сохранением перегрузки `const std::string&` для обратной совместимости).
     - Все методы переведены на получение подключения из пула:
       ```cpp
       auto connHandle = pool_->acquire();
       pqxx::work txn(*connHandle);
       ```
  3. В `main.cpp` создаётся единый экземпляр пула `database::ConnectionPool dbPool(dbConnStr, 10)` и передаётся во все репозитории.

---

### 2.2. Backend & Frontend: Курсорная пагинация сообщений (Limit + Before)

#### Проблема (До изменений)
Запрос сообщений чата выполнялся как:
```sql
SELECT ... FROM messages WHERE chat_id = $1 ORDER BY created_at ASC LIMIT $2;
```
При превышении лимита в 50 сообщений сервер всегда возвращал первые 50 **старых** сообщений от момента создания чата. Свежие сообщения пользователи не могли увидеть. Также отсутствовала возможность подгрузки истории назад во времени при скролле.

#### Что сделано (После изменений)
- **Файлы:**
  - `backend/src/repository/message/message_repository.h`, `.cpp`
  - `backend/src/service/chat/chat_service.h`, `.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
  - `frontend/src/services/api.ts`
- **Реализация:**
  1. В `MessageRepository` метод расширен: `getMessagesForChat(chatId, limit, beforeTimestamp)`.
     - Без курсора: подзапрос выбирает последние `limit` сообщений (`ORDER BY created_at DESC LIMIT $limit`), а внешний запрос сортирует их в хронологическом порядке (`ORDER BY sub.created_at ASC`). Пользователь всегда видит самые актуальные сообщения внизу чата.
     - С курсором `beforeTimestamp`: выбирает сообщения старше курсора (`WHERE m.chat_id = $1 AND m.created_at < $3::timestamptz ORDER BY created_at DESC LIMIT $limit`), используя существующий составной B-Tree индекс `idx_messages_chat_id_created_at`.
  2. В `ChatHandler` эндпоинт `GET /api/chats/<string>/messages`:
     - Считывает `req.url_params.get("limit")` (по умолчанию 50, диапазон 1..100).
     - Считывает `req.url_params.get("before")` (опциональный ISO timestamp).
  3. В `frontend/src/services/api.ts` метод `getMessages(chatId, limit = 50, before?)`:
     - Формирует query string `/chats/${chatId}/messages?limit=...&before=...`.
     - Сохраняет полную обратную совместимость с предыдущими вызовами.

---

### 2.3. DevOps & Frontend: Поддержка TLS / HTTPS и WSS (Nginx + Docker)

#### Проблема (До изменений)
Конфигурация Nginx и Docker Compose поддерживала исключительно порт 80 (HTTP). В спецификациях W3C интерфейс браузерной криптографии `window.crypto.subtle` жестко заблокирован во всех небезопасных контекстах (любые внешние IP и домены, кроме `localhost`). При развертывании на сервере E2EE-шифрование полностью падало.

#### Что сделано (После изменений)
- **Файлы:**
  - `frontend/nginx.conf`
  - `frontend/Dockerfile`
  - `docker-compose.yml`
  - `scripts/generate_certs.sh` (новый)
  - `scripts/generate_certs.ps1` (новый)
- **Реализация:**
  1. `frontend/nginx.conf`:
     - Добавлен слушатель `listen 443 ssl;` параллельно с `listen 80;`.
     - Настроены параметры SSL: `ssl_certificate /etc/nginx/ssl/server.crt;`, протоколы TLSv1.2 и TLSv1.3, надёжные шифросьюты.
     - Бесшовная маршрутизация HTTPS для Single Page Application, проксирование `/api/` и WebSocket (`wss://`) на порт 8080 C++ бэкенда.
  2. `frontend/Dockerfile`:
     - При сборке образа автоматически генерируется самоподписанный SSL-сертификат для `localhost` / `127.0.0.1` в `/etc/nginx/ssl/`, благодаря чему контейнер гарантированно запускается «из коробки» без предварительной ручной настройки.
     - Открыты порты `EXPOSE 80 443`.
  3. `docker-compose.yml`:
     - Добавлен проброс SSL-порта: `"${FRONTEND_SSL_PORT:-443}:443"`.
  4. Добавлены вспомогательные скрипты генерации сертификатов под произвольные домены/IP:
     - `scripts/generate_certs.sh` (Linux / macOS / Bash)
     - `scripts/generate_certs.ps1` (Windows PowerShell)

---

## Сводная таблица всех измененных файлов

| Файл | Компонент | Фаза | Тип изменения | Описание |
|---|---|---|---|---|
| `backend/src/security/crypto/crypto_service.h` | Backend / Crypto | Фаза 1 | Модификация | Расширение сигнатур `generateToken` и `verifyToken` параметрами секрета и времени жизни. |
| `backend/src/security/crypto/crypto_service.cpp` | Backend / Crypto | Фаза 1 | Модификация | Реализация RFC 7519 JWT (HS256) через OpenSSL, Base64Url и константное сравнение `CRYPTO_memcmp`. |
| `backend/src/service/chat/chat_service.h` | Backend / Service | Фазы 1, 2 | Модификация | Добавлен `isUserInChat`; `getChatHistory` расширен параметром `beforeTimestamp`. |
| `backend/src/service/chat/chat_service.cpp` | Backend / Service | Фазы 1, 2 | Модификация | Делегирование `isUserInChat` и вызов пагинированного `getMessagesForChat`. |
| `backend/src/transport/http/handlers/chat/chat_handler.cpp` | Backend / HTTP | Фазы 1, 2 | Модификация | Аутентификация Bearer, проверка прав (401/403) и парсинг query-параметров `limit`/`before`. |
| `backend/src/transport/ws/handlers/ws_message_handler.cpp` | Backend / WS | Фаза 1 | Модификация | Блокировка неавторизованных WS-сообщений и проверка членства в чате. |
| `backend/tests/crypto/test_crypto.cpp` | Backend / Tests | Фаза 1 | Новый | Модульные тесты PBKDF2, JWT HS256, защиты от подделки и истечения срока токена. |
| `frontend/src/types/message.ts` | Frontend / Types | Фаза 1 | Модификация | Добавлено поле `recipientKeys?: Record<string, string>` в `EncryptedPayload`. |
| `frontend/src/contexts/ChatContext.tsx` | Frontend / Context | Фаза 1 | Модификация | Схема Envelope Encryption для группового E2EE. |
| `backend/src/repository/connection_pool.h` | Backend / Repo | Фаза 2 | Новый | Потокобезопасный пул соединений PostgreSQL с RAII-дескрипторами `ConnectionHandle`. |
| `backend/src/repository/connection_pool.cpp` | Backend / Repo | Фаза 2 | Новый | Реализация пула `database::ConnectionPool` с переподключением и таймаутами ожидания. |
| `backend/src/repository/user/user_repository.h`, `.cpp` | Backend / Repo | Фаза 2 | Модификация | Подключение к пулу соединений `ConnectionPool`. |
| `backend/src/repository/chat/chat_repository.h`, `.cpp` | Backend / Repo | Фаза 2 | Модификация | Подключение к пулу соединений `ConnectionPool`. |
| `backend/src/repository/message/message_repository.h`, `.cpp` | Backend / Repo | Фаза 2 | Модификация | Подключение к пулу соединений и реализация SQL-запроса курсорной пагинации. |
| `backend/src/main.cpp` | Backend / Main | Фаза 2 | Модификация | Создание единого экземпляра `ConnectionPool` на 10 соединений и передача в репозитории. |
| `frontend/src/services/api.ts` | Frontend / API | Фаза 2 | Модификация | Поддержка параметров `limit` и `before` в методе `getMessages`. |
| `frontend/nginx.conf` | Frontend / Nginx | Фаза 2 | Модификация | Конфигурация SSL (порт 443), TLSv1.2/1.3, HTTPS и WSS проксирование. |
| `frontend/Dockerfile` | Frontend / Docker | Фаза 2 | Модификация | Автоматическая генерация fallback SSL-сертификата при сборке, порт 443. |
| `docker-compose.yml` | DevOps / Docker | Фаза 2 | Модификация | Проброс порта `443` для фронтенда. |
| `scripts/generate_certs.sh` | DevOps / Scripts | Фаза 2 | Новый | Bash-скрипт выпуска SSL-сертификата под пользовательский домен/IP. |
| `scripts/generate_certs.ps1` | DevOps / Scripts | Фаза 2 | Новый | PowerShell-скрипт выпуска SSL-сертификата под пользовательский домен/IP. |
| `description_edits.md` | Root / Docs | Фазы 1, 2 | Новый | Полный журнал изменений архитектуры и кодовой базы проекта. |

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
    -Ibackend/src -lfmt -lcrypto -lssl -lpthread -o run_test_crypto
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
