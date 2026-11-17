#include "logger/logger.h"
#include "config/config.h"
#include "security/keys/key_manager.h"

#include "repository/connection_pool.h"
#include "repository/user/user_repository.h"
#include "repository/chat/chat_repository.h"
#include "repository/message/message_repository.h"

#include "service/auth/auth_service.h"
#include "service/chat/chat_service.h"

// Роутеры и менеджеры
#include "transport/http/router/http_router.h"
#include "transport/ws/hub/ws_connection_manager.h"
#include "transport/ws/handlers/ws_message_handler.h"
#include "transport/ws/router/ws_router.h"

#include <crow.h>
#include <nlohmann/json.hpp>

int main() {
    const auto& config = InitConfig(".env");
    init_logger(config.log_level);

    uint16_t port = config.server.port;
    LOG_INFO("Запуск Messenger C++ HTTP Server на порту {}...", port);

    security::KeyManager::initializeServerKeys();

    std::string dbConnStr = config.db.get_connection_string();

    database::ConnectionPool dbPool(dbConnStr, 10);

    // Репозитории
    database::UserRepository userRepo(dbPool);
    database::ChatRepository chatRepo(dbPool);
    database::MessageRepository messageRepo(dbPool);

    // Сервисы
    service::AuthService authService(userRepo);
    service::ChatService chatService(chatRepo, messageRepo);

    // WebSocket инфраструктура
    transport::ws::WsConnectionManager wsManager;
    transport::ws::WsMessageHandler wsHandler(wsManager, messageRepo, &chatRepo);

    crow::SimpleApp app;

    std::string corsOrigin = config.server.cors_allowed_origins;

    // --- РЕГИСТРАЦИЯ ВСЕХ HTTP МАРШРУТОВ ЧЕРЕЗ РОУТЕР ---
    transport::http::HttpRouter::registerRoutes(app, authService, chatService, userRepo, &wsManager);

    // --- РЕГИСТРАЦИЯ WEBSOCKET МАРШРУТОВ ЧЕРЕЗ РОУТЕР ---
    transport::ws::WsRouter::registerRoutes(app, wsManager, wsHandler);

    // Системные ручки (корень и health-check)
    CROW_ROUTE(app, "/")([corsOrigin]() {
        nlohmann::json res;
        res["status"] = "online";
        res["service"] = "messenger-backend";
        crow::response resp(res.dump());
        resp.add_header("Content-Type", "application/json");
        resp.add_header("Access-Control-Allow-Origin", corsOrigin);
        return resp;
    });

    auto healthHandler = [&dbPool, corsOrigin]() {
        nlohmann::json res;
        try {
            auto connHandle = dbPool.acquire();
            if (connHandle->is_open()) {
                res["status"] = "healthy";
                res["database"] = "connected";
                crow::response resp(200, res.dump());
                resp.add_header("Content-Type", "application/json");
                resp.add_header("Access-Control-Allow-Origin", corsOrigin);
                return resp;
            }
        } catch (const std::exception& e) {
            res["status"] = "unhealthy";
            res["database"] = "disconnected";
            res["error"] = e.what();
            crow::response resp(503, res.dump());
            resp.add_header("Content-Type", "application/json");
            resp.add_header("Access-Control-Allow-Origin", corsOrigin);
            return resp;
        }
        res["status"] = "unhealthy";
        res["database"] = "disconnected";
        crow::response resp(503, res.dump());
        resp.add_header("Content-Type", "application/json");
        resp.add_header("Access-Control-Allow-Origin", corsOrigin);
        return resp;
    };

    CROW_ROUTE(app, "/health")(healthHandler);
    CROW_ROUTE(app, "/api/health")(healthHandler);

    // CORS preflight
    CROW_ROUTE(app, "/<path>")
        .methods(crow::HTTPMethod::OPTIONS)([corsOrigin](const std::string&) {
            crow::response resp(204);
            resp.add_header("Access-Control-Allow-Origin", corsOrigin);
            resp.add_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
            resp.add_header("Access-Control-Allow-Headers", "*");
            return resp;
        });

    app.port(port).multithreaded().run();
    return 0;
}