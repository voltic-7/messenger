#include "logger/logger.h"
#include "config/config.h"

// Добавили наши новые заголовочные файлы для базы, сервиса и хендлера
#include "security/keys/key_manager.h"
#include "repository/user/user_repository.h"
#include "service/auth/auth_service.h"
#include "transport/http/handlers/auth/auth_handler.h"

#include <crow.h>
#include <nlohmann/json.hpp>
#include <string>

int main() {
    // 1. Инициализация конфигурации (.env + переменные окружения)
    const auto& config = InitConfig(".env");

    // 2. Настройка уровня логирования из конфигурации
    init_logger(config.log_level);

    uint16_t port = config.server.port;
    LOG_INFO("Запуск Messenger C++ HTTP Server на порту {} (окружение: {})...", port, config.app_env);

    // 3. Инициализируем RSA-ключи сервера при старте
    security::KeyManager::initializeServerKeys();
    LOG_INFO("RSA-ключи сервера успешно инициализированы.");

    // 4. Инициализируем репозиторий БД (строку подключения можно вынести в config, 
    // но пока для примера соберем её из параметров конфигурации или передадим напрямую)
    std::string dbConnStr = "host=" + config.db.host + 
                            " port=" + std::to_string(config.db.port) + 
                            " dbname=" + config.db.name + 
                            " user=" + config.db.user + 
                            " password=" + config.db.password;
                            
    database::UserRepository userRepo(dbConnStr);

    // 5. Создаем сервис бизнес-логики авторизации
    service::AuthService authService(userRepo);

    crow::SimpleApp app;

    // --- РЕГИСТРАЦИЯ МАРШРУТОВ ---

    // Регистрируем наши новые маршруты авторизации и криптографии (/api/auth/register, /api/auth/login, /api/crypto/server-key)
    transport::http::AuthHandler::registerRoutes(app, authService);

    // Главный маршрут
    CROW_ROUTE(app, "/")([]() {
        nlohmann::json res;
        res["status"] = "online";
        res["service"] = "messenger-backend";
        res["version"] = "1.0.0";

        crow::response response(res.dump());
        response.add_header("Content-Type", "application/json");
        response.add_header("Access-Control-Allow-Origin", "*");
        return response;
    });

    // Health-check эндпоинт для docker-compose и мониторинга
    CROW_ROUTE(app, "/health")([]() {
        nlohmann::json res;
        res["status"] = "healthy";

        crow::response response(res.dump());
        response.add_header("Content-Type", "application/json");
        response.add_header("Access-Control-Allow-Origin", "*");
        return response;
    });

    // WebSocket маршрут для чата в реальном времени (на том же порту)
    CROW_WEBSOCKET_ROUTE(app, "/ws")
        .onopen([&](crow::websocket::connection& conn) {
            LOG_INFO("[WebSocket] Новое подключение: {}", conn.get_remote_ip());
        })
        .onclose([&](crow::websocket::connection& /*conn*/, const std::string& reason, uint16_t status_code) {
            LOG_WARN("[WebSocket] Клиент отключился (код: {}, причина: {})", status_code, reason);
        })
        .onmessage([&](crow::websocket::connection& conn, const std::string& data, bool is_binary) {
            if (!is_binary) {
                LOG_DEBUG("[WebSocket] Получено сообщение: {}", data);
                // Эхо-ответ клиенту
                conn.send_text(data);
            }
        });

    // Обработка preflight CORS запросов
    CROW_ROUTE(app, "/<path>")
        .methods(crow::HTTPMethod::OPTIONS)([](const std::string&) {
            crow::response response(204);
            response.add_header("Access-Control-Allow-Origin", "*");
            response.add_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
            response.add_header("Access-Control-Allow-Headers", "*");
            return response;
        });

    app.port(port).multithreaded().run();

    return 0;
}