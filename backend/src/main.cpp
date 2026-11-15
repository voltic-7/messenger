#include "logger/logger.h"
#include "config/config.h"
#include "security/keys/key_manager.h"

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

    std::string dbConnStr = "host=" + config.db.host +
                            " port=" + std::to_string(config.db.port) +
                            " dbname=" + config.db.name +
                            " user=" + config.db.user +
                            " password=" + config.db.password;

    // Репозитории
    database::UserRepository userRepo(dbConnStr);
    database::ChatRepository chatRepo(dbConnStr);
    database::MessageRepository messageRepo(dbConnStr);

    // Сервисы
    service::AuthService authService(userRepo);
    service::ChatService chatService(chatRepo, messageRepo);

    // WebSocket инфраструктура
    transport::ws::WsConnectionManager wsManager;
    transport::ws::WsMessageHandler wsHandler(wsManager, messageRepo);

    crow::SimpleApp app;

    // --- РЕГИСТРАЦИЯ ВСЕХ HTTP МАРШРУТОВ ЧЕРЕЗ РОУТЕР ---
    transport::http::HttpRouter::registerRoutes(app, authService, chatService, userRepo);

    // --- РЕГИСТРАЦИЯ WEBSOCKET МАРШРУТОВ ЧЕРЕЗ РОУТЕР ---
    transport::ws::WsRouter::registerRoutes(app, wsManager, wsHandler);

    // Системные ручки (корень и health-check)
    CROW_ROUTE(app, "/")([]() {
        nlohmann::json res;
        res["status"] = "online";
        res["service"] = "messenger-backend";
        crow::response resp(res.dump());
        resp.add_header("Content-Type", "application/json");
        resp.add_header("Access-Control-Allow-Origin", "*");
        return resp;
    });

    CROW_ROUTE(app, "/health")([]() {
        nlohmann::json res;
        res["status"] = "healthy";
        crow::response resp(res.dump());
        resp.add_header("Content-Type", "application/json");
        resp.add_header("Access-Control-Allow-Origin", "*");
        return resp;
    });

    // CORS preflight
    CROW_ROUTE(app, "/<path>")
        .methods(crow::HTTPMethod::OPTIONS)([](const std::string&) {
            crow::response resp(204);
            resp.add_header("Access-Control-Allow-Origin", "*");
            resp.add_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
            resp.add_header("Access-Control-Allow-Headers", "*");
            return resp;
        });

    app.port(port).multithreaded().run();
    return 0;
}