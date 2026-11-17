#!/bin/bash
set -e

CERT_DIR="$(cd "$(dirname "$0")/../certs" && pwd)"
mkdir -p "$CERT_DIR"

DOMAIN="${1:-localhost}"

echo "Генерация SSL-сертификата для '$DOMAIN' в $CERT_DIR..."

openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout "$CERT_DIR/server.key" \
  -out "$CERT_DIR/server.crt" \
  -subj "/C=RU/ST=Moscow/L=Moscow/O=Messenger/OU=Dev/CN=$DOMAIN" \
  -addext "subjectAltName=DNS:$DOMAIN,DNS:localhost,IP:127.0.0.1"

echo "Сертификаты успешно созданы:"
echo "  Ключ:        $CERT_DIR/server.key"
echo "  Сертификат:  $CERT_DIR/server.crt"
