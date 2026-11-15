#include "logger/logger.h"
#include "config/config.h"

#include "security/keys/key_manager.h"
#include "repository/user/user_repository.h"
#include "service/auth/auth_service.h"
#include "transport/http/handlers/auth/auth_handler.h"

// Подключаем компоненты WebSocket
#include "transport/ws/hub/ws_connection_manager.h"
#include "transport/ws/handlers/ws_message_handler.h"
#include "transport/ws/router/ws_router.h" // <-- Наш новый роутер

#include <crow.h>
#include <nlohmann/json.hpp>
#include <string>

int main() {
    const auto& config = InitConfig(".env");
    init_logger(config.log_level);

    uint16_t port = config.server.port;
    LOG_INFO("Запуск Messenger C++ HTTP Server на порту {} (окружение: {})...", port, config.app_env);

    security::KeyManager::initializeServerKeys();

    std::string dbConnStr = "host=" + config.db.host +
                            " port=" + std::to_string(config.db.port) +
                            " dbname=" + config.db.name +
                            " user=" + config.db.user +
                            " password=" + config.db.password;

    database::UserRepository userRepo(dbConnStr);
    service::AuthService authService(userRepo);

    // Инициализируем WebSocket компоненты
    transport::ws::WsConnectionManager wsManager;
    transport::ws::WsMessageHandler wsHandler(wsManager);

    crow::SimpleApp app;

    // 1. Регистрация HTTP маршрутов авторизации
    transport::http::AuthHandler::registerRoutes(app, authService);

    // 2. Регистрация WebSocket маршрутов через роутер
    transport::ws::WsRouter::registerRoutes(app, wsManager, wsHandler);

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

    // Health-check
    CROW_ROUTE(app, "/health")([]() {
        nlohmann::json res;
        res["status"] = "healthy";

        crow::response response(res.dump());
        response.add_header("Content-Type", "application/json");
        response.add_header("Access-Control-Allow-Origin", "*");
        return response;
    });

    // Обработка CORS preflight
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