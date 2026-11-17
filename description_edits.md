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
4. [Фаза 3: Синхронизация ключей и статусы сообщений (Key Recovery & Read Receipts)](#фаза-3-синхронизация-ключей-и-статусы-сообщений-key-recovery--read-receipts)
   - [3.1. Zero-Knowledge Key Vault: Резервное копирование и восстановление RSA-ключей](#31-zero-knowledge-key-vault-резервное-копирование-и-восстановление-rsa-ключей)
   - [3.2. Read Receipts: Статусы прочтения сообщений в БД, REST API и WebSocket](#32-read-receipts-статусы-прочтения-сообщений-в-бд-rest-api-и-websocket)
5. [Фаза 4: Эксплуатационная готовность и Production Hardening](#фаза-4-эксплуатационная-готовность-и-production-hardening)
   - [5.1. Backend: Глубокий Healthcheck с проверкой пула БД](#51-backend-глубокий-healthcheck-с-проверкой-пула-бд)
   - [5.2. Backend: Конфигурируемый CORS (CORS_ALLOWED_ORIGINS)](#52-backend-конфигурируемый-cors-cors_allowed_origins)
   - [5.3. API Docs: Синхронизация OpenAPI 3.0 / Swagger UI](#53-api-docs-синхронизация-openapi-30--swagger-ui)
   - [5.4. DevOps & Tooling: Скрипты проверки готовности и производственные переменные](#54-devops--tooling-скрипты-проверки-готовности-и-производственные-переменные)
   - [5.5. Frontend Security: Устранение обхода аутентификации (Удаление Mock-режима)](#55-frontend-security-устранение-обхода-аутентификации-удаление-mock-режима)
   - [5.6. UI/UX & Robustness: Устранение вылета в фиолетовый экран при создании чата](#56-uiux--robustness-устранение-вылета-в-фиолетовый-экран-при-создании-чата)
   - [5.7. Realtime & WebSocket: Устранение задержки первых сообщений, дублирования в БД и оповещение о создании диалога](#57-realtime--websocket-устранение-задержки-первых-сообщений-дублирования-в-бд-и-оповещение-о-создании-диалога)
   - [5.8. WebSocket Session & Delivery: Устранение устаревшей сессии сокета и 4-секундный тайм-аут с fallback на HTTP](#58-websocket-session--delivery-устранение-устаревшей-сессии-сокета-и-4-секундный-тайм-аут-с-fallback-на-http)
   - [5.9. Chat Visibility & Deduplication: Сокрытие диалога до отправки первого сообщения](#59-chat-visibility--deduplication-сокрытие-диалога-до-отправки-первого-сообщения)
   - [5.10. Group Chats & Mock Data Cleanup: Реальные участники групп и удаление моковых данных](#510-group-chats--mock-data-cleanup-реальные-участники-групп-и-удаление-моковых-данных)
   - [5.11. Removal of "Избранное" (Saved Messages): Полное удаление синтетического диалога «Избранное»](#511-removal-of-избранное-saved-messages-полное-удаление-синтетического-диалога-избранное)
   - [5.12. Group Management: Добавление участников в группу и опциональный выбор при создании](#512-group-management-добавление-участников-в-группу-и-опциональный-выбор-при-создании)
   - [5.13. Group Chat Sender Identity: Отображение имен и аватаров авторов в групповых чатах](#513-group-chat-sender-identity-отображение-имен-и-аватаров-авторов-в-групповых-чатах)
   - [5.14. Group History E2EE Key Sync & Graceful Fallback: Синхронизация сессионных ключей истории при добавлении участников](#514-group-history-e2ee-key-sync--graceful-fallback-синхронизация-сессионных-ключей-истории-при-добавлении-участников)
   - [5.15. Group Last Message Preview: Отображение автора и расшифрованного текста в превью сайдбара](#515-group-last-message-preview-отображение-автора-и-расшифрованного-текста-в-превью-сайдбара)
   - [5.16. Codebase Optimization & Refactoring: Устранение N+1 в БД, кэширование WebCrypto, очистка типов и костылей](#516-codebase-optimization--refactoring-устранение-n1-в-бд-кэширование-webcrypto-очистка-типов-и-костылей)
6. [Сводная таблица всех измененных файлов](#сводная-таблица-всех-измененных-файлов)
7. [Инструкции по сборке и запуску тестов](#инструкции-по-сборке-и-запуску-тестов)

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

## Фаза 3: Синхронизация ключей и статусы сообщений (Key Recovery & Read Receipts)

### 3.1. Zero-Knowledge Key Vault: Резервное копирование и восстановление RSA-ключей

#### Проблема (До изменений)
Закрытый RSA-ключ пользователя (`privateKeyPem`) генерировался браузером и хранился исключительно в `localStorage` (`messenger_keys_<username>`).
- При очистке кэша браузера, открытии вкладки в режиме «Инкогнито», входе с мобильного телефона или другого компьютера локальный закрытый ключ отсутствовал.
- Пользователь терял возможность расшифровать всю предшествующую историю своих диалогов и новые входящие сообщения (так как они зашифрованы его открытым ключом, а приватный ключ безвозвратно утрачен).
- Хранить приватный ключ на сервере в открытом виде категорически запрещено концепцией End-to-End Encryption (E2EE), так как это полностью нивелирует конфиденциальность переписки.

#### Что сделано (После изменений)
- **Файлы:**
  - `migrations/000002_add_encrypted_key_and_read_status.up.sql`, `.down.sql`
  - `backend/src/repository/user/user_repository.h`, `.cpp`
  - `backend/src/service/auth/auth_service.h`, `.cpp`
  - `backend/src/transport/http/handlers/auth/auth_handler.cpp`
  - `frontend/src/security/crypto/crypto.ts`
  - `frontend/src/types/user.ts`, `api.ts`
  - `frontend/src/services/api.ts`
  - `frontend/src/contexts/AuthContext.tsx`
  - `frontend/tests/hooks/useCrypto.test.ts`
- **Реализация:**
  1. **Криптографический протокол Zero-Knowledge Key Vault (`frontend/src/security/crypto/crypto.ts`):**
     - Реализован метод `deriveKeyFromPassword(password, salt)`: выводит 256-битный AES-ключ из мастер-пароля пользователя с использованием PBKDF2 (100 000 итераций, SHA-256).
     - Реализован метод `encryptPrivateKey(privateKeyPem, password)`: генерирует криптографически стойкую соль (16 байт) и вектор инициализации IV (12 байт), шифрует приватный RSA-ключ алгоритмом AES-256-GCM и сериализует результат в компактный JSON `{"v":1,"salt":...,"iv":...,"ciphertext":...}`.
     - Реализован метод `decryptPrivateKey(encryptedPayloadStr, password)`: извлекает соль и IV, выводит ключ из введённого пароля и выполняет расшифрование закрытого ключа.
     - Сервер никогда не получает мастер-ключ или пароль в открытом виде, обеспечивая абсолютный уровень Zero-Knowledge.
  2. **База данных (`migrations/`):**
     - Добавлена колонка `ALTER TABLE users ADD COLUMN IF NOT EXISTS encrypted_private_key TEXT;`.
  3. **Слой данных и API бэкенда (`user_repository`, `auth_service`, `auth_handler`):**
     - В структуру `UserRecord` и метод `createUser` добавлен параметр `encryptedPrivateKey`.
     - При регистрации (`POST /api/auth/register`) сервер принимает `encryptedPrivateKey` и сохраняет его в БД.
     - При авторизации (`POST /api/auth/login`) и запросе текущего профиля (`GET /api/auth/me`) сервер возвращает `encryptedPrivateKey`.
  4. **Бесшовное восстановление на клиенте (`AuthContext.tsx`):**
     - При регистрации (`register`): клиент автоматически шифрует сгенерированный закрытый ключ мастер-паролем перед отправкой в API.
     - При авторизации (`login`): если в `localStorage` отсутствуют ключи (новое устройство / инкогнито), клиент получает `encryptedPrivateKey` из ответа API, расшифровывает закрытый ключ паролем, введённым при входе, и восстанавливает связку ключей в `localStorage` и памяти приложения.

---

### 3.2. Read Receipts: Статусы прочтения сообщений в БД, REST API и WebSocket

#### Проблема (До изменений)
- В таблице `messages` отсутствовала колонка прочтения. Статус прочтения сообщений не сохранялся в базе данных.
- Обработчик WebSocket для событий `chat.read` и `read` в `ws_message_handler.cpp` лишь логировал факт прочтения в консоль (`LOG_INFO`), не изменяя состояние в базе данных и не уведомляя собеседника.
- В интерфейсе `MessageBubble.tsx` не было синхронизации галочек доставки и прочтения (одна серая галочка — отправлено/доставлено, две зелёные галочки — прочитано).

#### Что сделано (После изменений)
- **Файлы:**
  - `migrations/000002_add_encrypted_key_and_read_status.up.sql`, `.down.sql`
  - `backend/src/repository/message/message_repository.h`, `.cpp`
  - `backend/src/service/chat/chat_service.h`, `.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
  - `backend/src/transport/ws/handlers/ws_message_handler.cpp`
  - `frontend/src/types/api.ts`
  - `frontend/src/services/api.ts`
  - `frontend/src/contexts/ChatContext.tsx`
  - `frontend/src/components/chat/MessageBubble.tsx`
- **Реализация:**
  1. **База данных и индекс (`migrations/`):**
     - Добавлена колонка `ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;`.
     - Создан составной B-Tree индекс `CREATE INDEX IF NOT EXISTS idx_messages_chat_id_is_read ON messages(chat_id, is_read);` для ускорения выборки непрочитанных сообщений.
  2. **Репозиторий и сервис сообщений (`message_repository`, `chat_service`):**
     - Структура `MessageModel` дополнена полем `bool isRead{false}`.
     - В метод выборки `getMessagesForChat` добавлено извлечение `COALESCE(m.is_read, FALSE) AS is_read`.
     - Реализован метод `markMessagesAsRead(chatId, readerUserId, messageId)`:
       - Выполняет атомарный `UPDATE messages SET is_read = TRUE WHERE chat_id = $1::uuid AND (sender_id != $2::uuid OR sender_id IS NULL) AND is_read = FALSE ... RETURNING id::text, sender_id::text;`.
       - Гарантирует, что пользователь не может пометить свои собственные исходящие сообщения как прочитанные вместо собеседника.
       - Возвращает пары `(messageId, senderId)` обновлённых сообщений.
  3. **REST API (`chat_handler.cpp`):**
     - В `GET /api/chats/<id>/messages` добавлена отдача полей `isRead` и `status` (`read` / `sent`).
     - Добавлен защищённый эндпоинт `POST /api/chats/<string>/read`: принимает опциональный `messageId`, валидирует Bearer-токен и членство в чате, помечает сообщения и возвращает `{ "success": true, "markedCount": N }`.
  4. **WebSocket Real-time Broadcast (`ws_message_handler.cpp`):**
     - В обработчике `chat.read` вызывается `messageRepo_.markMessagesAsRead(chatId, senderUserId, msgId)`.
     - Для каждого автора прочитанных сообщений сервер генерирует и отправляет WebSocket-событие `chat.message_read` с пейлоадом `{ chatId, messageId, readerId }`.
     - Читателю отправляется подтверждение `chat.read_ack`.
  5. **Frontend UI & Real-Time Sync (`ChatContext.tsx`, `MessageBubble.tsx`):**
     - При открытии чата и загрузке сообщений клиент автоматически отправляет `chat.read` через WebSocket и вызывает `api.markChatAsRead(activeChatId)` при наличии входящих непрочитанных сообщений.
     - Клиент слушает сокет-события `chat.message_read` и `chat.message_ack`, реактивно обновляя статусы сообщений в `messagesMap` и превью последнего сообщения в списке чатов.
     - В компоненте `MessageBubble.tsx`:
       - `message.status === 'read' || message.isRead` — отображаются две зелёные галочки (`CheckCheck text-[#4fae6a]`).
       - `message.status === 'sent'` / `delivered` — отображается одна галочка (`Check text-[#6c98c6]`).
       - `message.status === 'sending'` — иконка часов (`Clock`).
       - `message.status === 'failed'` — кнопка «Повторить» (`AlertCircle`).

---

## 5. Фаза 4: Эксплуатационная готовность и Production Hardening

### 5.1. Backend: Глубокий Healthcheck с проверкой пула БД
- **Цель:** Предоставить надежные эндпоинты проверки жизнеспособности сервиса для Docker Compose healthcheck, Kubernetes liveness/readiness проб и мониторинга инфраструктуры.
- **Затронутые файлы:**
  - `backend/src/main.cpp`
- **Реализация:**
  1. Реализован глубокий опрос пула соединений: эндпоинт берет соединение из `ConnectionPool` через RAII `acquire()` и проверяет `connHandle->is_open()`.
  2. При успешном соединении возвращается статус `200 OK` с телом `{"status":"healthy","database":"connected"}`.
  3. При недоступности БД возвращается статус `503 Service Unavailable` с телом `{"status":"degraded","database":"disconnected"}`.
  4. Зарегистрированы оба маршрута: `/health` (для оркестраторов контейнеров) и `/api/health` (для обратных прокси/Nginx и фронтенд-проверок).

### 5.2. Backend: Конфигурируемый CORS (CORS_ALLOWED_ORIGINS)
- **Цель:** Исключить жестко захардкоженные заголовки `Access-Control-Allow-Origin: *` в коде и дать администраторам возможность ограничивать доверенные домены через переменные окружения в Production.
- **Затронутые файлы:**
  - `backend/src/config/config.h`
  - `backend/src/config/config.cpp`
  - `backend/src/main.cpp`
- **Реализация:**
  1. В `AppConfig` добавлено поле `std::string cors_allowed_origins{"*"}`.
  2. В `Config::loadFromEnv()` добавлено считывание переменной окружения `CORS_ALLOWED_ORIGINS` с безопасным дефолтным значением `*`.
  3. В `main.cpp` глобальные заголовки ответов и middleware предварительных запросов `OPTIONS` теперь используют значение из `config.cors_allowed_origins`.

### 5.3. API Docs: Синхронизация OpenAPI 3.0 / Swagger UI
- **Цель:** Привести спецификацию `api/openapi/openapi.yaml` в 100% соответствие с фактически реализованными эндпоинтами и DTO, поддерживая интерактивную документацию Swagger UI (порт `8081`).
- **Затронутые файлы:**
  - `api/openapi/openapi.yaml`
- **Реализация:**
  1. Добавлен маршрут `GET /auth/me` с описанием схемы возвращаемого профиля `User`.
  2. Добавлен маршрут `GET /chats/{chat_id}/messages` с поддержкой параметров курсорной пагинации `limit` и `before`.
  3. Добавлен маршрут `POST /chats/{chat_id}/read` для отметки сообщений прочитанными.
  4. Обновлены схемы компонентов:
     - `User`: добавлено поле `encryptedPrivateKey`.
     - `RegisterRequest`: добавлено опциональное поле `encryptedPrivateKey`.
     - `AuthResponse`: добавлено поле `encryptedPrivateKey`.
     - `Message`: добавлены поля `status` (enum: `sending`, `sent`, `delivered`, `read`, `failed`) и `recipientKeys`.
     - `HealthResponse`: добавлены поля `status` и `database`.
     - `WsEventType`: добавлены сокет-события `chat.read`, `chat.message_read`, `chat.read_ack`.

### 5.4. DevOps & Tooling: Скрипты проверки готовности и производственные переменные
- **Цель:** Предоставить администраторам удобные инструменты для автоматизированного аудита состояния всех контейнеров и сетевых портов, а также актуализировать конфигурацию окружения.
- **Затронутые файлы:**
  - `.env.example`
  - `docker-compose.yml`
  - `backend/src/config/config.cpp`
  - `scripts/prod_check.sh`
  - `scripts/prod_check.ps1`
- **Реализация:**
  1. В `.env.example` добавлены параметры `FRONTEND_SSL_PORT=443` и `CORS_ALLOWED_ORIGINS=*`.
  2. Разработаны кроссплатформенные скрипты диагностики (`scripts/prod_check.sh` для Linux/macOS и `scripts/prod_check.ps1` для Windows PowerShell), которые:
     - Проверяют статусы контейнеров Docker (`db`, `backend`, `frontend`, `swagger-ui`).
     - Тестируют доступность эндпоинта `/health` бэкенда и статус подключения к PostgreSQL.
     - Проверяют доступность портов `80`, `443`, `8080`, `8081`.
  3. В `docker-compose.yml` в секцию `backend` добавлена директива `env_file: - .env` и проброшена переменная `CORS_ALLOWED_ORIGINS: ${CORS_ALLOWED_ORIGINS:-*}`.
  4. В `backend/src/config/config.cpp` оптимизировано логирование отсутствия файла `.env`: при наличии системных переменных окружения (в Docker/k8s) лог пишется на уровне `INFO`, предотвращая ложные срабатывания `WARN`.

### 5.5. Frontend Security: Устранение обхода аутентификации (Удаление Mock-режима)
- **Цель:** Исключить возможность несанкционированного входа в приложение без валидации учетных данных через реальный C++ бэкенд и PostgreSQL.
- **Затронутые файлы:**
  - `frontend/src/services/api.ts`
  - `frontend/src/services/websocket.ts`
  - `frontend/src/components/auth/LoginForm.tsx`
  - `frontend/src/components/auth/RegisterForm.tsx`
- **Реализация:**
  1. В `frontend/src/services/api.ts` удалены флаг `isMockMode`, метод `handleMockFallback` и вся генерация синтетических сущностей на клиенте.
  2. Метод `request()` при `!response.ok` теперь напрямую извлекает ошибку от сервера (`errorData.error`) и выбрасывает исключение без подмены данных.
  3. В методах `login()` и `register()` удален перехват ошибок: статус `401 Unauthorized` и `409 Conflict` теперь корректно передаются на уровень компонентов форм.
  4. В `LoginForm.tsx` добавлена локализация ошибки (`Неверное имя пользователя или пароль`) и удален вводящий в заблуждение блок фиктивных демо-аккаунтов.
  5. В `RegisterForm.tsx` добавлена локализация ошибок (`Пользователь с таким именем уже существует`, `Некорректный RSA публичный ключ`).
  6. В `websocket.ts` удален `isSimulatedMode` и генерация фейковых сообщений от ботов.

### 5.6. UI/UX & Robustness: Устранение вылета в фиолетовый экран при создании чата
- **Цель:** Устранить критический сбой React (падение в фоновые обои при отсутствии `chat.members`) при поиске и выборе нового собеседника в модальном окне «Новый диалог».
- **Затронутые файлы:**
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
  - `frontend/src/contexts/ChatContext.tsx`
  - `frontend/src/components/chat/ChatListItem.tsx`
  - `frontend/src/components/ChatWindow.tsx`
  - `frontend/src/components/ErrorBoundary.tsx`
  - `frontend/src/App.tsx`
- **Реализация:**
  1. В `backend/src/transport/http/handlers/chat/chat_handler.cpp` в маршруте `POST /api/chats` после создания записи в БД вызывается выборка чата и возвращается полный JSON с массивом участников `members: [...]`.
  2. В `frontend/src/contexts/ChatContext.tsx` в методах `createDirectChat` и `createGroupChat` гарантировано наполнение поля `members: (newChat.members && newChat.members.length > 0) ? newChat.members : [user, targetUser]`.
  3. В `ChatListItem.tsx` и `ChatWindow.tsx` доступ к участникам чата защищен безопасными фолбэками: `const members = chat.members || [];`.
  4. Создан компонент `ErrorBoundary.tsx` в стилистике Telegram, предотвращающий «белый/фиолетовый экран смерти» и предоставляющий пользователю дружественный экран восстановления. Компонент подключен на корневом уровне в `App.tsx`.

### 5.7. Realtime & WebSocket: Устранение задержки первых сообщений, дублирования в БД и оповещение о создании диалога
- **Цель:** Обеспечить мгновенную доставку сообщений и появление новых чатов в реальном времени без необходимости ручной перезагрузки страницы (F5), устранить дублирование записей сообщений в PostgreSQL при отправке.
- **Затронутые файлы:**
  - `backend/src/transport/http/router/http_router.h`, `.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.h`, `.cpp`
  - `backend/src/transport/ws/handlers/ws_message_handler.cpp`
  - `backend/src/main.cpp`
  - `frontend/src/services/websocket.ts`
  - `frontend/src/types/api.ts`
  - `frontend/src/contexts/ChatContext.tsx`
- **Реализация:**
  1. В `frontend/src/services/websocket.ts` внедрен надежный Handshake-гейт `isAuthenticated`: отправка пакета `auth` происходит немедленно на событие `onopen`, а очередь бизнес-пакетов (`message`, `chat.read`) удерживается в буфере и сбрасывается (`flushQueue`) строго после получения серверного подтверждения `auth_ack`. Добавлен метод `isReady()`.
  2. В `backend/src/main.cpp`, `http_router` и `chat_handler` передан экземпляр `WsConnectionManager`. В эндпоинте `POST /api/chats` при создании нового диалога формируется и рассылается событие `chat.created` всем участникам, благодаря чему у получателя чат мгновенно появляется в списке без F5.
  3. В `backend/src/transport/http/handlers/chat/chat_handler.cpp` в `POST /api/chats/<string>/messages` добавлена рассылка через сокет всем подключенным участникам диалога.
  4. В `backend/src/transport/ws/handlers/ws_message_handler.cpp` в исходящие сообщения добавлена точная метка времени `createdAt` / `created_at` (ISO 8601 UTC).
  5. В `frontend/src/types/api.ts` тип `'chat.created'` включен в объединение `WsEventType`.
  6. В `frontend/src/contexts/ChatContext.tsx`:
     - Добавлена подписка на событие `chat.created` с автоматическим добавлением чата в стейт `chats`.
     - В `handleIncomingMessage` добавлена защитная авто-подгрузка `api.getChats()` при получении сообщения в чат, отсутствующий в локальном стейте.
     - В `sendMessage` и `retryMessage` устранена двойная отправка: при активном сокете (`wsClient.isReady()`) сообщение отправляется только через WebSocket, исключая создание дублирующих строк в БД. HTTP API используется в качестве резервного канала при разрыве сокета.


### 5.8. WebSocket Session & Delivery: Устранение устаревшей сессии сокета и 4-секундный тайм-аут с fallback на HTTP API
- **Цель:** Исключить зависание сообщений со статусом «отправка» (иконка часов `🕒`) при смене пользователя или временных сбоях сокета, гарантировать обновление списка диалогов у получателя при создании нового чата.
- **Затронутые файлы:**
  - `backend/src/transport/ws/hub/ws_connection_manager.cpp`
  - `frontend/src/services/websocket.ts`
  - `frontend/src/contexts/AuthContext.tsx`
  - `frontend/src/contexts/ChatContext.tsx`
- **Реализация:**
  1. В `frontend/src/services/websocket.ts`:
     - В методе `connect(token)` добавлена проверка актуальности токена: если передан новый токен пользователя, соединение немедленно закрывается с очисткой состояния (`isAuthenticated = false`) и открывается заново. Устранен ранний `return`, препятствовавший переавторизации в той же вкладке.
     - В методе `disconnect()` сбрасываются токен, флаг авторизации и очередь сообщений.
  2. В `frontend/src/contexts/AuthContext.tsx`:
     - При вызове `login()` и `register()` вызывается явный `wsClient.disconnect()` перед инициализацией нового сеанса `wsClient.connect(token)`, гарантируя чистую авторизацию сокета под новым пользователем.
  3. В `backend/src/transport/ws/hub/ws_connection_manager.cpp`:
     - В методе `addConnection` реализована очистка устаревших записей пользователя из `connections_`, если дескриптор соединения `conn` переназначается новому `userId`.
  4. В `frontend/src/contexts/ChatContext.tsx`:
     - В методах `sendMessage` и `retryMessage` внедрен 4-секундный тайм-аут: если квитанция подтверждения доставки (ACK) от WebSocket-сервера не поступила в течение 4 секунд, клиент автоматически отправляет сообщение через надежный резервный канал `api.sendMessage(...)`, переводя статус из `sending` в `sent`.
     - Добавлена обработка событий `'error'` от WebSocket.
     - При получении события `chat.created` или входящего сообщения от нового диалога вызывается `refreshChats()` с полной расшифровкой E2EE и сохранением диалога «Избранное».
---

### 5.9. Chat Visibility & Deduplication: Сокрытие диалога до отправки первого сообщения
- **Цель:** Исключить отображение пустого диалога у получателя и в общем списке чатов до тех пор, пока в диалог не отправлено хотя бы одно сообщение (поведение в стиле Telegram), а также предотвратить создание дублирующих строк личных чатов в PostgreSQL.
- **Затронутые файлы:**
  - `backend/src/repository/chat/chat_repository.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
  - `frontend/src/contexts/ChatContext.tsx`
- **Реализация:**
  1. В `backend/src/repository/chat/chat_repository.cpp`:
     - В методе `createChat`: перед вставкой новой строки в `chats` для личного диалога (`!isGroup && userIds.size() == 2`) выполняется поиск существующего диалога между этими двумя пользователями. Если диалог уже существует, возвращается его `id`, предотвращая дублирование в БД.
     - В методе `getUserChats`: в SQL-запрос выборки чатов добавлено условие `AND (c.is_group = TRUE OR EXISTS (SELECT 1 FROM messages m WHERE m.chat_id = c.id))`, благодаря чему личные диалоги без сообщений не возвращаются клиенту при загрузке или обновлении страницы.
  2. В `backend/src/transport/http/handlers/chat/chat_handler.cpp`:
     - В обработчике `POST /api/chats` рассылка WebSocket-события `chat.created` ограничена только групповыми чатами (`if (wsManager && isGroup)`). Для личных диалогов собеседник получит чат вместе с первым входящим сообщением (`chat.new_message`).
  3. В `frontend/src/contexts/ChatContext.tsx`:
     - В мемоизированном селекторе `filteredChats` добавлена фильтрация: отображаются системный диалог «Избранное», групповые чаты, текущий активный диалог (`activeChatId === c.id`, пока отправитель набирает текст), а все прочие личные диалоги отображаются только при наличии `c.lastMessage?.content`. При переходе отправителя в другой чат без отправки сообщения пустой диалог автоматически скрывается из боковой панели.

### 5.10. Group Chats & Mock Data Cleanup: Реальные участники групп и удаление моковых данных
- **Цель:** Исключить использование фиктивных моковых пользователей (`alex_sec`, `elena_crypto` и др.) в интерфейсе создания групп, реализовать полноценный поиск и множественный выбор зарегистрированных пользователей из PostgreSQL, отображать состав участников в настройках чата и очистить кодовую базу от искусственных плейсхолдеров.
- **Затронутые файлы:**
  - `frontend/src/components/ChatList.tsx`
  - `frontend/src/components/ChatWindow.tsx`
  - `frontend/src/components/auth/LoginForm.tsx`
  - `frontend/src/components/auth/RegisterForm.tsx`
  - `api/openapi/openapi.yaml`
- **Реализация:**
  1. В `frontend/src/components/ChatList.tsx`:
     - Полностью удален статичный массив `['alex_sec', 'elena_crypto', 'dmitry_dev', 'anna_qa']`.
     - Внедрена динамическая подгрузка зарегистрированных пользователей из базы данных через `api.searchUsers` при открытии модального окна создания группы.
     - Добавлено поле поиска участников по логину `groupUserSearchQuery` с динамической фильтрацией.
     - Реализован блок выбранных участников (чипсы `@username ✕` с общим счетчиком).
     - Добавлен список реальных пользователей с аватарами, инициалами и кастомными Telegram-чекбоксами с возможностью выбора кликом по строке.
     - В `createGroupChat` передаются реальные UUID выбранных пользователей (`selectedGroupUsers.map(u => u.id)`).
     - Плейсхолдер названия группы заменен на нейтральный `Например: Рабочая группа`.
  2. В `frontend/src/components/ChatWindow.tsx`:
     - В модальное окно настроек чата добавлена секция «Участники группы» с отображением реальных аватаров, логинов всех членов группы и бейджа `вы` для текущего пользователя.
  3. В формах авторизации (`LoginForm.tsx`, `RegisterForm.tsx`):
     - Заменены моковые плейсхолдеры (`alex_sec`, `cipher_agent`) на нейтральные `Введите имя пользователя` и `Придумайте имя пользователя`.
  4. В `api/openapi/openapi.yaml`:
     - Очищены примеры данных: `example: alex_sec` заменено на `example: username`.

### 5.11. Removal of "Избранное" (Saved Messages): Полное удаление синтетического диалога «Избранное»
- **Цель:** Исключить синтетический диалог «Избранное» (`saved-messages`) из всех слоев клиентского приложения (боковое меню, список чатов, контекст состояния, окно диалога и типы данных).
- **Затронутые файлы:**
  - `frontend/src/types/chat.ts`
  - `frontend/src/contexts/ChatContext.tsx`
  - `frontend/src/components/layout/Sidebar.tsx`
  - `frontend/src/components/chat/ChatListItem.tsx`
  - `frontend/src/components/ChatWindow.tsx`
- **Реализация:**
  1. В `frontend/src/types/chat.ts`:
     - Удалено опциональное поле `isSavedMessages?: boolean` из интерфейса `Chat`.
  2. В `frontend/src/contexts/ChatContext.tsx`:
     - Удален метод `openSavedMessages: () => void` из интерфейса `ChatContextType` и контекста.
     - Полностью удалена вспомогательная функция `ensureSavedMessagesChat`.
     - В `refreshChats` список чатов `setChats(decryptedChats)` устанавливается напрямую из бэкенда без инъекции фиктивного элемента «Избранное».
     - В `filteredChats` удалена проверка `c.id === 'saved-messages' || c.isSavedMessages`.
     - В `encryptMessageContent` удалена ветка шифрования для «Избранного», логика строго разграничена на личные и групповые чаты.
  3. В `frontend/src/components/layout/Sidebar.tsx`:
     - Удалена кнопка «Избранное» из выпадающего бокового меню (drawer).
     - Удалены неиспользуемые импорты `useChat` и иконка `Bookmark`.
  4. В `frontend/src/components/chat/ChatListItem.tsx`:
     - Удален расчет флага `isSavedMessages` и кастомный синий аватар с иконкой закладки `Bookmark`.
     - Логика заголовка и аватара унифицирована под личные диалоги и группы.
  5. В `frontend/src/components/ChatWindow.tsx`:
     - Удалены проверки `isSavedMessages` в заголовке, подзаголовке и аватаре окна чата.
     - Удалена заглушка «Сохраняйте сюда важные сообщения, заметки и ссылки 📌», заменена на стандартное состояние «Сообщений пока нет. Начните беседу!».
     - Удален импорт иконки `Bookmark`.

### 5.12. Group Management: Добавление участников в группу и опциональный выбор при создании
- **Цель:** Обеспечить возможность расширения состава участников группы после ее создания (через интерфейс окна чата и настроек), реализовать защищенный REST API эндпоинт `POST /api/chats/{chatId}/members` с проверкой прав и реалтайм WebSocket-оповещениями, а также сделать добавление участников при начальном создании группы опциональным.
- **Затронутые файлы:**
  - `backend/src/repository/chat/chat_repository.h`, `.cpp`
  - `backend/src/service/chat/chat_service.h`, `.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
  - `api/openapi/openapi.yaml`
  - `frontend/src/types/api.ts`
  - `frontend/src/services/api.ts`
  - `frontend/src/contexts/ChatContext.tsx`
  - `frontend/src/components/ChatList.tsx`
  - `frontend/src/components/ChatWindow.tsx`
- **Реализация:**
  1. В `frontend/src/components/ChatList.tsx`:
     - Снято требование обязательного выбора участников при создании группы: кнопка «Создать» активна сразу после ввода названия группы (`!groupName.trim()`).
     - В обработчике `handleCreateGroup` устранено блокирующее условие `selectedGroupUsers.length === 0`, добавлено состояние `isCreatingGroup` для защиты от повторных нажатий и поддержка подтверждения по клавише `Enter`.
     - Подпись поля изменена на «Добавить участников (необязательно):».
     - При создании группы без выбора участников передается пустой список `memberIds: []`, создатель группы становится ее первым участником.
  2. В `backend/src/repository/chat/chat_repository.h`, `.cpp`:
     - Добавлен метод `isGroup(chatId)` для проверки признака группового чата в таблице `chats`.
     - Добавлен метод `addMembers(chatId, userIds)` для пакетной вставки участников в `chat_members` с `ON CONFLICT DO NOTHING`.
     - Добавлен метод `getChatMembers(chatId)` для получения актуального списка участников (`userId`, `username`, `publicKey`) с сортировкой по времени вступления.
  3. В `backend/src/service/chat/chat_service.h`, `.cpp`:
     - Добавлены методы `isGroupChat`, `addMembers` и `getChatMembers` с валидацией членства запрашивающего пользователя в группе.
  4. В `backend/src/transport/http/handlers/chat/chat_handler.cpp`:
     - Реализован защищенный маршрут `POST /api/chats/<string>/members`:
       - Проверка JWT авторизации.
       - Проверка нахождения инициатора в чате (403 Forbidden).
       - Проверка группового статуса чата (400 Bad Request при попытке добавить в direct-диалог).
       - Рассылка события `chat.created` добавленным пользователям (группа мгновенно появляется в сайдбаре).
       - Рассылка события `chat.members_updated` всем участникам группы.
  5. В `api/openapi/openapi.yaml`:
     - Документирован эндпоинт `POST /api/chats/{chatId}/members` и схема `AddMembersRequest`.
     - В схеме `CreateChatRequest` свойство `memberIds` сделано опциональным.
  6. В `frontend/src/types/api.ts` и `frontend/src/services/api.ts`:
     - Добавлен тип `AddMembersPayload` и событие `'chat.members_updated'` в `WsEventType`.
     - Реализован метод `api.addChatMembers(chatId, userIds)`.
  7. В `frontend/src/contexts/ChatContext.tsx`:
     - Внедрен метод `addChatMembers(chatId, userIds)`.
     - Добавлена обработка события сокета `'chat.members_updated'` с реактивным обновлением состава группы и вызовом `refreshChats()`.
  8. В `frontend/src/components/ChatWindow.tsx`:
     - В шапке группы (меню трех точек) добавлен пункт «Добавить участников» с иконкой `UserPlus`.
     - В модальном окне «Настройки чата» в блоке участников добавлена кнопка «+ Добавить».
     - Реализовано модальное окно `AddMembersModal` с живым поиском по зарегистрированным пользователям через `api.searchUsers`, автоматической фильтрацией уже состоящих в группе пользователей, чипсами выбранных и Telegram-чекбоксами.

### 5.13. Group Chat Sender Identity: Отображение имен и аватаров авторов в групповых чатах
- **Цель:** Обеспечить постоянное и безотказное отображение цветных юзернеймов (`@username`) и аватаров авторов сообщений в групповых чатах как при загрузке истории (REST API), так и при получении сообщений в реальном времени (WebSocket).
- **Затронутые файлы:**
  - `backend/src/transport/ws/handlers/ws_message_handler.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
  - `frontend/src/services/api.ts`
  - `frontend/src/contexts/ChatContext.tsx`
  - `frontend/src/components/ChatWindow.tsx`
  - `frontend/src/components/chat/MessageBubble.tsx`
  - `frontend/src/components/chat/ChatListItem.tsx`
- **Реализация:**
  1. В `backend/src/transport/ws/handlers/ws_message_handler.cpp`:
     - Извлечение имени отправителя из входящего пейлоада (`senderUsername` / `sender_username`) либо динамический поиск по `chatRepo_->getChatMembers(chatId)`.
     - Включение полей `senderUsername` и `sender_username` в рассылаемый широковещательный пакет `message`.
  2. В `backend/src/transport/http/handlers/chat/chat_handler.cpp`:
     - В `POST /api/chats/<string>/messages`: разрешение юзернейма отправителя из `chatService.getChatMembers(chatId)` и включение `senderUsername` / `sender_username` в HTTP-ответ и WebSocket-оповещение.
     - В `GET /api/chats/<string>/messages`: добавление `sender_username` в массив ответов наряду с `senderUsername`.
  3. В `frontend/src/services/api.ts`:
     - В методах `getMessages` и `sendMessage` добавлена явная нормализация полей `senderId` и `senderUsername` (поддержка camelCase и snake_case).
  4. В `frontend/src/contexts/ChatContext.tsx`:
     - В `sendMessage`: передача `senderUsername: user.username` в полезной нагрузке WebSocket-сообщения.
     - В `loadChatMessages`: поиск автора в `currentChat.members` по `senderId` с заполнением `senderUsername`.
     - В `handleIncomingMessage`: динамическое сопоставление `incoming.senderId` / `incoming.from_user_id` с составом участников чата `targetChat.members` для гарантированного наполнения `senderUsername`.
  5. В `frontend/src/components/ChatWindow.tsx`:
     - При рендеринге списка сообщений `displayedMessages.map` добавлено динамическое разрешение автора по `activeChat.members` (`m.id === msg.senderId || m.userId === msg.senderId`) с передачей `effectiveUsername` в `MessageBubble`.
  6. В `frontend/src/components/chat/MessageBubble.tsx`:
     - Введена переменная `displayName = message.senderUsername || (showSenderHeader && !isOutgoing ? 'Участник' : '')`.
     - Устранено скрытие плашки автора: аватар с инициалами и цветной никнейм `@<username>` отображаются всегда для всех входящих сообщений в групповом чате.
  7. В `frontend/src/components/chat/ChatListItem.tsx`:
     - Добавлено извлечение имени автора последнего сообщения из `chat.members`, если в самом сообщении `senderUsername` не был установлен.

### 5.14. Group History E2EE Key Sync & Graceful Fallback: Синхронизация сессионных ключей истории при добавлении участников
- **Цель:** Исключить отображение [Зашифрованное E2EE сообщение] у новых участников, добавленных в существующую группу, путем автоматической передачи сессионных симметричных ключей (Key Re-wrapping) клиентом приглашающего, а также внедрить понятный информативный статус 🔒 *«Сообщение отправлено до вашего вступления в группу»* для недоступных сообщений.
- **Затронутые файлы:**
  - backend/src/repository/message/message_repository.h, .cpp
  - backend/src/service/chat/chat_service.h, .cpp
  - backend/src/transport/http/handlers/chat/chat_handler.cpp
  - pi/openapi/openapi.yaml
  - frontend/src/types/api.ts
  - frontend/src/services/api.ts
  - frontend/src/contexts/ChatContext.tsx
  - frontend/src/components/chat/MessageBubble.tsx
  - frontend/src/components/chat/ChatListItem.tsx
- **Реализация:**
  1. В backend/src/repository/message/message_repository.h, .cpp:
     - Добавлена структура RecipientKeyUpdate { messageId, userId, wrappedKey }.
     - Реализован транзакционный метод atchUpdateRecipientKeys(chatId, updates) с блокировкой FOR UPDATE и обновлением JSON-поля 
ecipientKeys[userId] = wrappedKey в таблице messages.content.
     - Использовано безопасное текстовое сопоставление id::text =  AND chat_id::text =  для исключения ошибок приведения типов при наличии не-UUID идентификаторов сообщений.
  2. В backend/src/service/chat/chat_service.h, .cpp:
     - Добавлен метод syncMessageKeys(chatId, requesterUserId, updates) с проверкой членства инициатора в чате.
  3. В backend/src/transport/http/handlers/chat/chat_handler.cpp:
     - Реализован защищенный маршрут POST /api/chats/<string>/messages/sync-keys:
       - Проверка JWT авторизации.
       - Проверка нахождения инициатора в чате (403 Forbidden).
       - Парсинг массива updates и пакетное обновление ключей в БД.
       - WebSocket-бродкаст события chat.keys_synced всем участникам чата через wsManager->broadcastToChat(...) при успешном обновлении ключей.
  4. В pi/openapi/openapi.yaml:
     - Документирован эндпоинт POST /api/chats/{chat_id}/messages/sync-keys и схемы SyncKeysRequest, SyncKeyItem, SyncKeysResponse, WsKeysSyncedPayload.
  5. В frontend/src/types/api.ts:
     - Добавлен тип 'chat.keys_synced' в WsEventType.
  6. В frontend/src/services/api.ts:
     - Добавлен метод pi.syncMessageRecipientKeys(chatId, updates).
     - В getMessages и sendMessage гарантировано сохранение исходного encryptedContent (JSON-пейлоада).
  7. В frontend/src/contexts/ChatContext.tsx:
     - В ddChatMembers: после добавления участников в группу клиент приглашающего перебирает сообщения чата (получая актуальные сырые данные через pi.getMessages), расшифровывает сессионный AES-ключ своим RSA-приватным ключом, зашифровывает его открытыми ключами новых участников и отправляет пакет на сервер через pi.syncMessageRecipientKeys, а также обновляет локальный стейт сообщений.
     - Добавлена подписка на событие WebSocket 'chat.keys_synced' с автоматической перезагрузкой и расшифровкой сообщений, мгновенно снимая плашку блокировки у новых участников без перезагрузки страницы (F5).
     - В decryptMessageContent: при обнаружении пакета payload.recipientKeys без ключа для текущего пользователя возвращается статус [E2EE_KEY_UNAVAILABLE].
  8. В frontend/src/components/chat/MessageBubble.tsx:
     - Для маркеров [E2EE_KEY_UNAVAILABLE] и [Зашифрованное E2EE сообщение] выводится защитный бейдж с иконкой Lock: 🔒 *«Сообщение отправлено до вашего вступления в группу»*.
  9. В frontend/src/components/chat/ChatListItem.tsx:
     - В сайдбаре для таких сообщений отображается статус *«Зашифрованное сообщение»*.

### 5.15. Group Last Message Preview: Отображение автора и расшифрованного текста в превью сайдбара
- **Цель:** Исключить отображение статуса «Зашифрованное сообщение» под заголовком группы при наличии расшифрованных сообщений в чате, гарантировать вывод актуального автора и текста последнего сообщения (например, `alfa: i am alfa`) как при загрузке страницы, так и в реальном времени.
- **Затронутые файлы:**
  - `backend/src/repository/chat/chat_repository.h`, `.cpp`
  - `backend/src/transport/http/handlers/chat/chat_handler.cpp`
  - `frontend/src/services/api.ts`
  - `frontend/src/contexts/ChatContext.tsx`
  - `frontend/src/components/chat/ChatListItem.tsx`
- **Реализация:**
  1. В `backend/src/repository/chat/chat_repository.h`, `.cpp`:
     - В структуру `ChatRecord` добавлены поля `lastMessageId`, `lastMessageSenderId`, `lastMessageSenderUsername`, `lastMessageIsRead`.
     - Запрос `lastMsgQuery` расширен выборкой `m.id, m.sender_id, u.username, m.content, m.created_at, m.is_read` с `LEFT JOIN users u`.
  2. В `backend/src/transport/http/handlers/chat/chat_handler.cpp`:
     - В `GET /api/chats` объект `lastMessage` дополнен полями `id`, `senderId`, `sender_id`, `senderUsername`, `sender_username`, `content`, `encryptedContent`, `isRead`.
  3. В `frontend/src/services/api.ts`:
     - В методе `getChats()` добавлена нормализация всех метаданных `lastMessage`.
  4. В `frontend/src/contexts/ChatContext.tsx`:
     - В `refreshChats`: извлечение и резолв `senderUsername` из состава участников `c.members` при расшифровке превью.
     - В `useEffect` загрузки чатов: добавлена зависимость `keysData?.privateKeyPem` для гарантированной повторной расшифровки превью после восстановления RSA-ключей.
     - В `loadChatMessages`: при загрузке сообщений активного чата поле `lastMessage` в `chats` синхронизируется с последним расшифрованным сообщением `processed[processed.length - 1]`.
     - В `handleKeysSynced`: при получении события сокета `chat.keys_synced` превью `lastMessage` немедленно обновляется расшифрованным сообщением в реальном времени.
  5. В `frontend/src/components/chat/ChatListItem.tsx`:
     - Корректное определение автора сообщения через `effectiveSenderUsername` и проверка флага `isLastMsgOutgoing` (по `currentUserId`, `user.username` или `isOutgoing`).
     - В групповых чатах отображается префикс автора в формате `{effectiveSenderUsername}: {content}`.

### 5.16. Codebase Optimization & Refactoring: Устранение N+1 в БД, кэширование WebCrypto, очистка типов и костылей
- **Цель:** Провести глубокую оптимизацию и рефакторинг кодовой базы бэкенда (C++20) и фронтенда (React/TypeScript), ликвидировать узкие места производительности (N+1 запросы к PostgreSQL, повторный импорт RSA-ключей WebCrypto), удалить костыли `(m as any)` и дублирование логики, сохранив 100% существующего функционала.
- **Затронутые файлы:**
  - `backend/src/repository/chat/chat_repository.cpp`
  - `backend/src/repository/message/message_repository.cpp`
  - `backend/src/repository/user/user_repository.cpp`
  - `frontend/src/security/crypto/crypto.ts`
  - `frontend/src/security/crypto/useCrypto.ts` (удален)
  - `frontend/src/contexts/ChatContext.tsx`
  - `frontend/src/components/ChatWindow.tsx`
  - `frontend/src/components/chat/ChatListItem.tsx`
  - `frontend/src/services/api.ts`
- **Реализация:**
  1. В `backend/src/repository/chat/chat_repository.cpp`:
     - Ликвидирована проблема N+1 запросов в `getUserChats(userId)`: вместо $1 + 2N$ запросов (41 сетевой раундтрип для 20 чатов) выполняются ровно **2 оптимизированных запроса**:
       - Запрос списка чатов с последним сообщением и его автором через `LEFT JOIN LATERAL` за 1 шаг.
       - Пакетный запрос участников для всех найденных чатов через `cm.chat_id IN (...)`.
  2. В `backend/src/repository/message/message_repository.cpp`:
     - В методе `batchUpdateRecipientKeys` внедрена группировка входящего вектора обновлений по `messageId` через `std::unordered_map`. Для каждого уникального сообщения блокировка `SELECT FOR UPDATE` и запись выполняются ровно 1 раз, сократив транзакции и обращения к диску в 2 раза при добавлении нескольких участников в группу.
  3. В `backend/src/repository/user/user_repository.cpp`:
     - Устаревший вывод в сырой поток `std::cerr` заменен на стандартизированный макрос `LOG_ERROR(...)` из `logger/logger.h`.
  4. В `frontend/src/security/crypto/crypto.ts`:
     - Внедрено in-memory кэширование `Map<string, CryptoKey>` (`privateKeyCache` и `publicKeyCache`) для импортированных RSA-ключей. Повторные ресурсоемкие операции WebCrypto `subtle.importKey` (парсинг PKCS#8 ASN.1) заменены на мгновенные $O(1)$ обращения к кэшу, устранив микрофризы интерфейса при открытии чатов с десятками сообщений.
  5. В `frontend/src/security/crypto/useCrypto.ts`:
     - Полностью удален мертвый неиспользуемый файл.
  6. В `frontend/src/contexts/ChatContext.tsx`:
     - Выделен универсальный типизированный хелпер `enrichMessage(...)`, устранивший 5 копипаст-блоков резолва авторов и статусов сообщений.
     - Ликвидированы все хаки `as any` в подписках WebSocket (`chat.new_message`, `chat.created`, `chat.members_updated`, `chat.keys_synced`, `chat.message_ack`, `chat.message_read`, `chat.read`).
     - Удалены костыли `(m as any).userId` в `addChatMembers`.
  7. В `frontend/src/components/ChatWindow.tsx`:
     - Оптимизирован цикл рендеринга `displayedMessages.map`: устранен избыточный поиск `activeChat.members?.find` на каждое сообщение и костыли `(m as any)`, используются предрасчитанные `msg.senderUsername` и `msg.isOutgoing`.
  8. В `frontend/src/components/chat/ChatListItem.tsx`:
     - Очищен доступ к полям участников без `(m as any).userId`.
  9. В `frontend/src/services/api.ts`:
     - В методе `getChats()` введен строгий интерфейс `RawChatMessage`, устранены все типы `(c.lastMessage as any)`.

## 6. Сводная таблица всех измененных файлов

| Файл | Компонент | Фаза | Тип изменения | Описание |
|---|---|---|---|---|
| `migrations/000002_add_encrypted_key_and_read_status.up.sql` | DB / Migrations | Фаза 3 | Новый | Миграция добавления `encrypted_private_key` в `users` и `is_read` с индексом в `messages`. |
| `migrations/000002_add_encrypted_key_and_read_status.down.sql` | DB / Migrations | Фаза 3 | Новый | Откат миграции Фазы 3. |
| `backend/src/security/crypto/crypto_service.h` | Backend / Crypto | Фаза 1 | Модификация | Расширение сигнатур `generateToken` и `verifyToken` параметрами секрета и времени жизни. |
| `backend/src/security/crypto/crypto_service.cpp` | Backend / Crypto | Фаза 1 | Модификация | Реализация RFC 7519 JWT (HS256) через OpenSSL, Base64Url и константное сравнение `CRYPTO_memcmp`. |
| `backend/src/repository/user/user_repository.h`, `.cpp` | Backend / Repo | Фазы 2, 3, 5 | Модификация | Подключение к `ConnectionPool`, сохранение и выборка `encrypted_private_key`, замена cerr на `LOG_ERROR`. |
| `backend/src/service/auth/auth_service.h`, `.cpp` | Backend / Service | Фаза 3 | Модификация | Передача `encryptedPrivateKey` при регистрации и возврат в `AuthResult` при логине. |
| `backend/src/transport/http/handlers/auth/auth_handler.cpp` | Backend / HTTP | Фаза 3 | Модификация | Парсинг и отдача `encryptedPrivateKey` в `/api/auth/register`, `/api/auth/login`, `/api/auth/me`. |
| `backend/src/repository/message/message_repository.h`, `.cpp` | Backend / Repo | Фазы 2, 3, 5 | Модификация | Поле `isRead`, выборка `is_read`, атомарный метод `markMessagesAsRead`, транзакционный `batchUpdateRecipientKeys` с группировкой по `messageId`. |
| `backend/src/service/chat/chat_service.h`, `.cpp` | Backend / Service | Фазы 1, 2, 3, 5 | Модификация | Методы `isUserInChat`, пагинация, `markMessagesAsRead`, `isGroupChat`, `addMembers`, `getChatMembers`. |
| `backend/src/transport/http/router/http_router.h`, `.cpp` | Backend / HTTP | Фаза 4 | Модификация | Передача `WsConnectionManager` в HTTP-роутер и регистрацию чат-обработчиков. |
| `backend/src/transport/http/handlers/chat/chat_handler.h`, `.cpp` | Backend / HTTP | Фазы 1, 2, 3, 4, 5 | Модификация | Ограничение `chat.created` группами, пагинация, WebSocket-бродкаст, эндпоинт `POST /api/chats/{chatId}/members`, проброс `senderUsername`. |
| `backend/src/transport/ws/handlers/ws_message_handler.cpp` | Backend / WS | Фазы 1, 3, 4, 5 | Модификация | Проверка прав, обновление `is_read` в БД, рассылка `chat.message_read`, генерация ISO `createdAt`, резолв `senderUsername`. |
| `backend/src/transport/ws/hub/ws_connection_manager.cpp` | Backend / WS | Фаза 5 | Модификация | Очистка устаревших связок пользователь-сокет при повторной авторизации с того же соединения. |
| `backend/src/repository/chat/chat_repository.h`, `.cpp` | Backend / Repo | Фазы 2, 5 | Модификация | Пул соединений, дедупликация диалогов, фильтрация пустых чатов, методы `addMembers`, `isGroup`, `getChatMembers`, ликвидация N+1 в `getUserChats` (LATERAL JOIN). |
| `backend/src/repository/connection_pool.h`, `.cpp` | Backend / Repo | Фаза 2 | Новый | Потокобезопасный пул соединений PostgreSQL с RAII-дескрипторами `ConnectionHandle`. |
| `backend/src/main.cpp` | Backend / Main | Фазы 2, 4 | Модификация | Подключение `ConnectionPool`, healthcheck БД, конфигурируемый CORS, передача `wsManager` в `HttpRouter`. |
| `backend/src/config/config.h`, `.cpp` | Backend / Config | Фаза 4 | Модификация | Поддержка переменной `CORS_ALLOWED_ORIGINS` и оптимизация логирования при наличии системных переменных. |
| `api/openapi/openapi.yaml` | API / Docs | Фазы 4, 5 | Модификация | Актуализация OpenAPI 3.0, эндпоинт добавления участников `POST /api/chats/{id}/members`, опциональный `memberIds`. |
| `.env.example` | DevOps / Config | Фаза 4 | Модификация | Добавлены `FRONTEND_SSL_PORT` и `CORS_ALLOWED_ORIGINS`. |
| `scripts/prod_check.sh` | DevOps / Scripts | Фаза 4 | Новый | Bash-скрипт проверки состояния контейнеров, БД и доступности портов. |
| `scripts/prod_check.ps1` | DevOps / Scripts | Фаза 4 | Новый | PowerShell-скрипт проверки состояния контейнеров, БД и доступности портов. |
| `backend/tests/crypto/test_crypto.cpp` | Backend / Tests | Фаза 1 | Новый | Модульные тесты PBKDF2, JWT HS256, защиты от подделки и истечения срока токена. |
| `frontend/src/security/crypto/crypto.ts` | Frontend / Crypto | Фазы 3, 5 | Модификация | Методы `deriveKeyFromPassword` (PBKDF2), `encryptPrivateKey`, `decryptPrivateKey` (AES-GCM), кэш импорта ключей `privateKeyCache`/`publicKeyCache`. |
| `frontend/src/security/crypto/useCrypto.ts` | Frontend / Crypto | Фаза 5 | Удаление | Удален неиспользуемый файл (мертвый код). |
| `frontend/src/types/user.ts` | Frontend / Types | Фаза 3 | Модификация | Добавлено опциональное поле `encryptedPrivateKey?: string` в интерфейс `User`. |
| `frontend/src/types/chat.ts` | Frontend / Types | Фаза 5 | Модификация | Удаление синтетического свойства `isSavedMessages` из интерфейса `Chat`. |
| `frontend/src/types/api.ts` | Frontend / Types | Фазы 3, 4, 5 | Модификация | Поле `encryptedPrivateKey`, интерфейсы `AddMembersPayload`, `SyncKeysRequest`, сокет-события `chat.members_updated`, `chat.keys_synced`. |
| `frontend/src/types/message.ts` | Frontend / Types | Фаза 1 | Модификация | Добавлено поле `recipientKeys?: Record<string, string>` в `EncryptedPayload`. |
| `frontend/src/services/api.ts` | Frontend / API | Фазы 2, 3, 4, 5 | Модификация | Поддержка `encryptedPrivateKey`, пагинация, метод `markChatAsRead`, `addChatMembers`, `syncMessageRecipientKeys`, типизация `RawChatMessage`. |
| `frontend/src/components/auth/LoginForm.tsx` | Frontend / UI | Фазы 4, 5 | Модификация | Локализация ошибок (401), удаление демо-аккаунтов и моковых плейсхолдеров. |
| `frontend/src/components/auth/RegisterForm.tsx` | Frontend / UI | Фазы 4, 5 | Модификация | Локализация ошибок (409) и удаление моковых плейсхолдеров. |
| `frontend/src/services/websocket.ts` | Frontend / WS | Фазы 4, 5 | Модификация | Auth Gate (`auth_ack`), буферизация очереди, переподключение при смене токена, метод `isReady()`. |
| `frontend/src/contexts/AuthContext.tsx` | Frontend / Context | Фазы 3, 5 | Модификация | Шифрование ключа при регистрации, восстановление при логине, явный `wsClient.disconnect()` при смене пользователя. |
| `frontend/src/contexts/ChatContext.tsx` | Frontend / Context | Фазы 1, 3, 4, 5 | Модификация | Envelope E2EE, синхронизация ключей, типизированный хелпер `enrichMessage`, очистка от `as any` и дублирования логики. |
| `frontend/src/components/layout/Sidebar.tsx` | Frontend / UI | Фаза 5 | Модификация | Удаление пункта меню «Избранное», иконки `Bookmark` и неиспользуемого `useChat`. |
| `frontend/src/components/ChatList.tsx` | Frontend / UI | Фаза 5 | Модификация | Динамический поиск участников группы в PostgreSQL, опциональный выбор участников при создании группы. |
| `frontend/src/components/chat/ChatListItem.tsx` | Frontend / UI | Фазы 4, 5 | Модификация | Защищенный доступ `chat.members || []`, нормализованные типы участников, префикс автора в группах. |
| `frontend/src/components/ChatWindow.tsx` | Frontend / UI | Фазы 4, 5 | Модификация | Модальное окно `AddMembersModal`, список участников группы, оптимизированный цикл рендеринга сообщений без дублирующих поисков. |
| `frontend/src/components/ErrorBoundary.tsx` | Frontend / UI | Фаза 4 | Новый | Telegram-styled перехватчик фатальных ошибок React-дерева с кнопкой восстановления. |
| `frontend/src/App.tsx` | Frontend / Core | Фаза 4 | Модификация | Подключение `ErrorBoundary` на верхнем уровне приложения. |
| `frontend/src/components/chat/MessageBubble.tsx` | Frontend / UI | Фазы 3, 5 | Модификация | Отображение двух зеленых галочек (`CheckCheck`), аватара с инициалами и цветного ника `@username` в группах. |
| `frontend/tests/hooks/useCrypto.test.ts` | Frontend / Tests | Фаза 3 | Модификация | Интеграционные тесты Zero-Knowledge Key Vault (успешное восстановление и отказ при неверном пароле). |
| `frontend/nginx.conf` | Frontend / Nginx | Фаза 2 | Модификация | Конфигурация SSL (порт 443), TLSv1.2/1.3, HTTPS и WSS проксирование. |
| `frontend/Dockerfile` | Frontend / Docker | Фаза 2 | Модификация | Автоматическая генерация fallback SSL-сертификата при сборке, порт 443. |
| `docker-compose.yml` | DevOps / Docker | Фазы 2, 4 | Модификация | Проброс порта `443` для фронтенда, директива `env_file` и переменная `CORS_ALLOWED_ORIGINS` для бэкенда. |
| `scripts/generate_certs.sh` | DevOps / Scripts | Фаза 2 | Новый | Bash-скрипт выпуска SSL-сертификата под пользовательский домен/IP. |
| `scripts/generate_certs.ps1` | DevOps / Scripts | Фаза 2 | Новый | PowerShell-скрипт выпуска SSL-сертификата под пользовательский домен/IP. |
| `description_edits.md` | Root / Docs | Фазы 1, 2, 3, 4, 5 | Модификация | Полный журнал изменений архитектуры и кодовой базы проекта. |

---

## 7. Инструкции по сборке и запуску тестов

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
