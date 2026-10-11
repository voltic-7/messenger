FROM ubuntu:26.04

# Runtime-библиотеки, совпадающие по версии с Ubuntu в WSL
RUN apt-get update && apt-get install -y --no-install-recommends \
    libssl3 \
    libpq5 \
    libpqxx-dev \
    libfmt-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Копируем скомпилированный бинарник
COPY cmake-build-debug/backend_server /app/backend_server

EXPOSE 8080

CMD ["./backend_server"]
