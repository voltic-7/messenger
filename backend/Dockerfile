# ==========================================
# 1. Builder Stage: сборка бинарника C++
# ==========================================
FROM ubuntu:24.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    ninja-build \
    pkg-config \
    git \
    ca-certificates \
    libssl-dev \
    libpqxx-dev \
    libfmt-dev \
    nlohmann-json3-dev \
    libasio-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Копируем исходные файлы
COPY CMakeLists.txt ./
COPY src/ ./src/

# Конфигурируем и собираем проект в Release режиме с помощью Ninja
RUN cmake -B build -S . -G Ninja -DCMAKE_BUILD_TYPE=Release \
    && cmake --build build --target backend_server

# ==========================================
# 2. Runtime Stage: легковесный образ запуска
# ==========================================
FROM ubuntu:24.04

RUN apt-get update && apt-get install -y --no-install-recommends \
    libssl3 \
    libpq5 \
    libpqxx-dev \
    libfmt-dev \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Создаем непривилегированного системного пользователя и группу
RUN groupadd -r appgroup && useradd -r -g appgroup -d /app -s /sbin/nologin appuser

WORKDIR /app

# Копируем скомпилированный бинарник из builder stage с правами appuser
COPY --from=builder --chown=appuser:appgroup /app/build/backend_server /app/backend_server

USER appuser

EXPOSE 8080

CMD ["./backend_server"]
