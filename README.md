# Messenger — Secure Real-Time Messenger 💬🔐

[![C++20](https://img.shields.io/badge/C%2B%2B-20-blue.svg?logo=c%2B%2B)](https://en.cppreference.com/w/cpp/20)
[![Crow](https://img.shields.io/badge/Backend-Crow%20C%2B%2B-00599C.svg)](https://crowcpp.org/)
[![React](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TS-61DAFB.svg?logo=react)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-38B2AC.svg?logo=tailwind-css)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL%2016-336791.svg?logo=postgresql)](https://www.postgresql.org/)
[![Docker Compose](https://img.shields.io/badge/Deploy-Docker%20Compose-2496ED.svg?logo=docker)](https://docs.docker.com/compose/)
[![OpenAPI](https://img.shields.io/badge/API-OpenAPI%203.0.3-85EA2D.svg?logo=openapi-initiative)](https://swagger.io/specification/)

Высокопроизводительный клиент-серверный мессенджер реального времени с поддержкой сквозного шифрования (E2EE), чистой модульной архитектурой (**Clean Architecture**) и полной контейнеризацией через **Docker Compose**.

---

## 📌 Оглавление

1. [Ключевые возможности](#-ключевые-возможности)
2. [Архитектура проекта](#-архитектура-проекта)
3. [Стек технологий](#-стек-технологий)
4. [Модели базы данных (ER-схема)](#-модели-базы-данных-er-схема)
5. [Спецификация API и WebSocket](#-спецификация-api-и-websocket)
6. [Быстрый старт (Docker Compose)](#-быстрый-старт-docker-compose)
7. [Локальная разработка](#-локальная-разработка)
8. [Конфигурация окружения (.env)](#-конфигурация-окружения-env)
9. [Документация](#-документация)

---

## 🚀 Ключевые возможности

* **Высокая производительность ядра:** Бэкенд написан на C++20 с асинхронным фреймворком Crow на базе Boost.Asio.
* **Обмен сообщениями в реальном времени:** Постоянное двунаправленное соединение по протоколу WebSocket (`/ws`) на том же порту, что и REST API.
* **Сквозное шифрование (E2EE):** Сообщения шифруются на клиенте асимметричным публичным ключом получателя; сервер является защищенным ретранслятором шифротекстов.
* **Надежная авторизация:** Аутентификация на основе JWT-токенов (Bearer) и криптостойкое хеширование паролей с солью через OpenSSL.
* **Реляционная СУБД с ACID:** PostgreSQL 16 с транзакционными миграциями схемы через легковесный бинарник `migrate/migrate`.
* **Современный SPA-клиент:** Отзывчивый веб-интерфейс на React 18, TypeScript, Tailwind CSS v4 и Vite с поддержкой темной темы.
* **Интерактивная документация:** Встроенный Swagger UI (OpenAPI 3.0.3) для исследования и тестирования API в браузере.

---

## 🏗 Архитектура проекта

Проект организован по принципам **Clean Architecture** (чистая архитектура с разделением на независимые слои):

```
messenger/
├── api/                           # Спецификация контрактов API
│   └── openapi/
│       └── openapi.yaml           # Спецификация OpenAPI 3.0.3 (источник правды)
├── docs/                          # Техническая документация
│   └── about_project.docx         # Детальное архитектурное описание проекта
├── migrations/                    # SQL-миграции схемы базы данных
│   ├── 000001_init.up.sql         # Создание таблиц, индексов и связей
│   └── 000001_init.down.sql       # Безопасный откат схемы
├── backend/                       # Серверная часть (C++20)
│   ├── CMakeLists.txt             # Сборка проекта CMake
│   ├── Dockerfile                 # Многоэтапный Docker-образ бэкенда
│   └── src/
│       ├── main.cpp               # Точка входа, регистрация роутов и запуск Crow
│       ├── config/                # Чтение .env и типизированный AppConfig
│       ├── logger/                # Многопоточный логгер с ANSI-подсветкой
│       ├── models/                # Доменные сущности (User, Chat, Message)
│       ├── repository/            # Слой доступа к БД через libpqxx
│       ├── service/               # Бизнес-логика (AuthService, ChatService)
│       ├── security/              # Хеширование, JWT и менеджер E2EE ключей
│       └── transport/             # Сетевой слой:
│           ├── http/              # REST: HttpRouter, AuthHandler, UserHandler, ChatHandler
│           └── ws/                # WebSocket: WsRouter, WsConnectionManager, WsMessageHandler
├── frontend/                      # Клиентская часть (React 18 / Vite)
│   ├── src/                       # Компоненты, сокет-клиент, хуки и страницы
│   ├── Dockerfile                 # Multi-stage сборка с веб-сервером Nginx
│   └── package.json
├── docker-compose.yml             # Декларативная оркестрация сервисов
├── .env.example                   # Шаблон переменных окружения
└── README.md
```

### Схема взаимодействия слоев (Clean Architecture)

```
[Клиентский браузер / React]
        │
   (HTTP / WS)
        ▼
[Transport Layer]        ──> HttpRouter (REST) / WsRouter (WebSocket)
        │
        ▼
[Service Layer]          ──> AuthService / ChatService (Use Cases)
        │
   ┌────┴────────────────────────┐
   ▼                             ▼
[Security Layer]          [Repository Layer] ──> libpqxx
(OpenSSL, JWT, Keys)             │
                                 ▼
                          [PostgreSQL 16]
```

---

## 🛠 Стек технологий

| Область | Технология | Версия | Описание / Роль в проекте |
| :--- | :--- | :--- | :--- |
| **Backend Core** | C++ | C++20 | Ядро системы: максимальная скорость, zero-cost abstractions, строгая типизация |
| **Web Framework** | Crow | latest | Асинхронный HTTP и WebSocket сервер на базе Boost.Asio |
| **Database Driver**| libpqxx | v7.x | Официальный C++ клиент PostgreSQL с поддержкой транзакций RAII |
| **Cryptography** | OpenSSL | 3.x | CSPRNG, хеширование паролей с солью, ключи RSA/ECC, подпись JWT |
| **JSON** | nlohmann/json | 3.x | Сериализация и валидация данных |
| **Formatting** | {fmt} | 10.x | Высокоскоростное типобезопасное форматирование строк для логгера |
| **Build System** | CMake | 3.20+ | Кроссплатформенная декларативная сборка с FetchContent |
| **Frontend** | React | 18.2 | Декларативный UI с хуками жизненного цикла |
| **Language** | TypeScript | 5.x | Статическая типизация для клиентских моделей и сокет-событий |
| **Build Tool** | Vite | 5.4+ | Сверхбыстрая сборка и dev-сервер с мгновенным HMR |
| **Styles** | Tailwind CSS | v4 | Современная адаптивная верстка и темная тема |
| **Icons** | Lucide React | 1.x | Векторные иконки интерфейса |
| **Database** | PostgreSQL | 16-alpine | Реляционная СУБД с гарантией ACID |
| **Migrations** | golang-migrate| v4.18.2 | Легковесный бинарник миграций (~20 МБ) без JVM-зависимостей |
| **Orchestration** | Docker Compose | v2+ | Декларативное управление контейнерами и сетями |
| **Documentation** | Swagger UI | v5.33.0 | Веб-интерфейс для интерактивного тестирования OpenAPI |

---

## 🗄 Модели базы данных (ER-схема)

База данных нормализована (3NF) и использует идентификаторы **UUID v4** (`gen_random_uuid()`) для защиты от перебора ID.

```
       ┌──────────────────────┐                  ┌──────────────────────┐
       │        users         │                  │        chats         │
       ├──────────────────────┤                  ├──────────────────────┤
       │ id: UUID (PK)        │                  │ id: UUID (PK)        │
       │ username: VARCHAR    │                  │ is_group: BOOLEAN    │
       │ password_hash: TEXT  │                  │ name: VARCHAR        │
       │ public_key: TEXT     │                  │ created_at: TIMESTAMPTZ
       │ created_at: TIMESTAMPTZ                 └──────────┬───────────┘
       └──────────┬───────────┘                             │
                  │ 1                                     1 │
                  │                                         │
                  │          ┌──────────────────────┐       │
                  └─────────►│     chat_members     │◄──────┘
                           M ├──────────────────────┤ M
                             │ chat_id: UUID (FK)   │
                             │ user_id: UUID (FK)   │
                             │ joined_at: TIMESTAMPTZ
                             │ PK(chat_id, user_id) │
                             └──────────────────────┘
                  │ 1                                     1 │
                  │                                         │
                  │          ┌──────────────────────┐       │
                  └─────────►│       messages       │◄──────┘
                           M ├──────────────────────┤ M
                             │ id: UUID (PK)        │
                             │ chat_id: UUID (FK)   │ ON DELETE CASCADE
                             │ sender_id: UUID (FK) │ ON DELETE SET NULL
                             │ content: TEXT        │ (E2EE шифротекст)
                             │ created_at: TIMESTAMPTZ
                             └──────────────────────┘
```

### Основные таблицы:
1. **`users`** — аккаунты пользователей, уникальный логин, соль+хеш пароля, открытый ключ для E2EE.
2. **`chats`** — диалоги 1-на-1 (`is_group = false`) и групповые чаты (`is_group = true`).
3. **`chat_members`** — связующая таблица Many-to-Many с составным первичным ключом `(chat_id, user_id)` и индексом по `user_id`.
4. **`messages`** — история переписки. Содержит зашифрованный контент (`content`), мягкую привязку к автору (`ON DELETE SET NULL`) и составной индекс `(chat_id, created_at DESC)` для быстрой пагинации.

---

## 📡 Спецификация API и WebSocket

### 1. HTTP REST API (Порт 8080)

Все защищенные эндпоинты требуют заголовок: `Authorization: Bearer <jwt_token>`.

| Метод | Эндпоинт | Описание | Доступ |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Проверка жизнеспособности сервиса (healthcheck) | Публичный |
| `GET` | `/crypto/server-key` | Получение открытого ключа сервера | Публичный |
| `POST` | `/auth/register` | Регистрация нового аккаунта (`username`, `password`, `public_key`) | Публичный |
| `POST` | `/auth/login` | Вход и получение JWT-токена (`username`, `password`) | Публичный |
| `GET` | `/users` | Поиск и список зарегистрированных пользователей | Авторизован |
| `GET` | `/chats` | Получение списка всех чатов текущего пользователя | Авторизован |
| `POST` | `/chats` | Создание нового диалога или группы | Авторизован |

### 2. WebSocket Protocol (`/ws` на порту 8080)

Служит исключительно для передачи событий реального времени. Сообщения передаются в формате JSON с обязательным полем `type`:

* **Отправка сообщения (Client $\to$ Server):**
  ```json
  {
    "type": "chat.send_message",
    "payload": {
      "chat_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "content": "Зашифрованное E2EE сообщение"
    }
  }
  ```
* **Подтверждение доставки (Server $\to$ Client):**
  ```json
  {
    "type": "chat.message_ack",
    "chat_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "status": "delivered"
  }
  ```
* **Новое входящее сообщение (Server $\to$ Client):**
  ```json
  {
    "type": "chat.new_message",
    "payload": {
      "id": "e47b3b4d-...",
      "chat_id": "9b1deb4d-...",
      "sender_id": "1a2b3c4d-...",
      "content": "Зашифрованное E2EE сообщение",
      "created_at": "2026-10-12T21:00:00Z"
    }
  }
  ```
* **Heartbeat:** `{"type": "ping"}` $\longleftrightarrow$ `{"type": "pong"}`.

---

## ⚡ Быстрый старт (Docker Compose)

### Требования
* [Docker Desktop](https://www.docker.com/products/docker-desktop/) (v24+) или Docker Engine + Docker Compose v2.

### 1. Клонирование репозитория
```bash
git clone https://github.com/voltic-7/messenger.git
cd messenger
```

### 2. Настройка файла переменных окружения
Создайте локальный `.env` файл из готового шаблона:
```bash
cp .env.example .env
```
*(Значения по умолчанию в `.env` уже готовы для немедленного локального запуска).*

### 3. Запуск всех сервисов
```bash
docker compose up -d --build
```

### 4. Доступ к компонентам
После успешного старта будут доступны следующие сервисы:

* 🌐 **Frontend (Веб-интерфейс):** [http://localhost](http://localhost) (порт 80)
* ⚙️ **Backend REST API:** [http://localhost:8080](http://localhost:8080)
* 🔌 **WebSocket эндпоинт:** `ws://localhost:8080/ws`
* 📖 **Swagger UI (Документация):** [http://localhost:8081](http://localhost:8081)
* 🗄 **PostgreSQL:** `localhost:5432` (пользователь/пароль: `postgres / postgres`)

Для просмотра логов в реальном времени:
```bash
docker compose logs -f backend
```

Для остановки контейнеров:
```bash
docker compose down
```

---

## 💻 Локальная разработка

### Сборка и запуск бэкенда (C++)
Для разработки на хосте (например, в CLion или VS Code):

```bash
# 1. Запустите только базу данных в Docker
docker compose up -d postgres

# 2. Перейдите в папку бэкенда и соберите проект через CMake
cd backend
mkdir build && cd build
cmake ..
cmake --build .

# 3. Запуск бинарника
./backend_server
```

### Запуск фронтенда (React / Vite)
```bash
cd frontend
npm install
npm run dev
```
Фронтенд будет доступен по адресу `http://localhost:5173`.

---

## ⚙️ Конфигурация окружения (.env)

Файл `.env` организован по доменным секциям согласно методологии 12-Factor App:

```ini
# ==============================================================================
# Application & Environment
# ==============================================================================
APP_ENV=development          # development | test | production
NODE_ENV=development
LOG_LEVEL=DEBUG              # DEBUG | INFO | WARN | ERROR

# ==============================================================================
# Backend Server (Crow HTTP & WebSocket)
# ==============================================================================
SERVER_HOST=0.0.0.0
SERVER_PORT=8080
WS_PORT=8080

# ==============================================================================
# Database (PostgreSQL)
# ==============================================================================
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=postgres
DB_HOST=localhost            # 'localhost' вне докера, 'db' внутри docker compose
DB_PORT=5432

# ==============================================================================
# Security & Authentication
# ==============================================================================
JWT_SECRET=dev_jwt_secret_key_change_me_in_production_min_32_chars
JWT_EXPIRES_IN=86400         # Время жизни токена в секундах (24 часа)

# ==============================================================================
# Documentation (Swagger UI)
# ==============================================================================
SWAGGER_PORT=8081

# ==============================================================================
# Frontend Client (Vite / React)
# ==============================================================================
VITE_API_URL=http://localhost:8080
VITE_WS_URL=ws://localhost:8080/ws
```

---

## 📚 Документация

* **[OpenAPI 3.0.3 Спецификация](api/openapi/openapi.yaml)** — машиночитаемый контракт REST API и WebSocket.
* **[Архитектурное описание проекта (Word .docx)](docs/about_project.docx)** — детальный документ с разбором каждого модуля бэкенда, моделей БД и обоснованием архитектурных решений.

---

## 📄 Лицензия

Проект распространяется под лицензией [MIT](LICENSE).
