#!/usr/bin/env bash
set -e

echo "Messenger Health Check"
echo "----------------------"

FAILED=0

check_service() {
    local name="$1"
    local status
    status=$(docker inspect -f '{{.State.Status}}' "$name" 2>/dev/null || echo "not_found")
    local health
    health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$name" 2>/dev/null || echo "none")

    if [ "$status" = "running" ]; then
        if [ "$health" = "healthy" ] || [ "$health" = "none" ]; then
            printf "  %-25s [RUNNING] (health: %s)\n" "$name" "$health"
        else
            printf "  %-25s [UNHEALTHY] (health: %s)\n" "$name" "$health"
            FAILED=1
        fi
    elif [ "$status" = "exited" ] && [ "$name" = "messenger_migrations" ]; then
        local exit_code
        exit_code=$(docker inspect -f '{{.State.ExitCode}}' "$name" 2>/dev/null || echo "1")
        if [ "$exit_code" = "0" ]; then
            printf "  %-25s [COMPLETED] (migrations applied successfully)\n" "$name"
        else
            printf "  %-25s [FAILED] (exit code %s)\n" "$name" "$exit_code"
            FAILED=1
        fi
    else
        printf "  %-25s [STOPPED / NOT FOUND] (status: %s)\n" "$name" "$status"
        FAILED=1
    fi
}

echo ""
echo "[1/3] Состояние контейнеров:"
check_service "messenger_db"
check_service "messenger_migrations"
check_service "messenger_backend"
check_service "messenger_frontend"
check_service "messenger_swagger"

echo ""
echo "[2/3] Проверка HTTP эндпоинтов:"
HEALTH_RESP=$(curl -s -m 5 http://localhost:8080/health || echo "")
if echo "$HEALTH_RESP" | grep -q '"status":"healthy"'; then
    echo "  Backend Direct (:8080):      OK -> $HEALTH_RESP"
else
    echo "  Backend Direct (:8080):      FAILED -> $HEALTH_RESP"
    FAILED=1
fi

NGINX_API_RESP=$(curl -s -m 5 http://localhost/api/health || echo "")
if echo "$NGINX_API_RESP" | grep -q '"status":"healthy"'; then
    echo "  Nginx Proxy (:80/api):       OK -> $NGINX_API_RESP"
else
    echo "  Nginx Proxy (:80/api):       FAILED -> $NGINX_API_RESP"
    FAILED=1
fi

echo ""
echo "[3/3] Сетевые порты:"
for port in 80 443 8080 8081; do
    if curl -s -k -m 3 -o /dev/null "http://localhost:${port}" 2>/dev/null || curl -s -k -m 3 -o /dev/null "https://localhost:${port}" 2>/dev/null; then
        printf "  Port %-5s: OPEN\n" "$port"
    else
        printf "  Port %-5s: CLOSED / TIMEOUT\n" "$port"
    fi
done

echo ""
if [ $FAILED -eq 0 ]; then
    echo "Status: All services operational"
else
    echo "Status: Service issues detected"
fi
exit $FAILED
