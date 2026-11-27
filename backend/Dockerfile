# Builder stage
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

# Копируем исходные файлы и тесты
COPY CMakeLists.txt ./
COPY src/ ./src/
COPY tests/ ./tests/

# Конфигурируем, собираем и прогоняем unit-тесты
RUN cmake -B build -S . -G Ninja -DCMAKE_BUILD_TYPE=Release \
    && cmake --build build \
    && ctest --test-dir build --output-on-failure

# Runtime stage
FROM ubuntu:24.04

RUN apt-get update && apt-get install -y --no-install-recommends \
    libssl3 \
    libpq5 \
    libpqxx-7.8t64 \
    libfmt9 \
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
