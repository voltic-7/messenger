#include "logger/logger.h"
#include "logger/crow_log_adapter.h"
#include "config/config.h"

#include "repository/connection_pool.h"
#include "repository/user/user_repository.h"
#include "repository/chat/chat_repository.h"
#include "repository/message/message_repository.h"

#include "service/auth/auth_service.h"
#include "service/chat/chat_service.h"

#include "transport/app_type.h"
#include "transport/http/http_utils.h"
#include "transport/http/router/http_router.h"
#include "transport/ws/hub/ws_connection_manager.h"
#include "transport/ws/handlers/ws_message_handler.h"
#include "transport/ws/router/ws_router.h"

int main() {
    const auto& config = InitConfig(".env");

    static logging::CrowLogHandler crowLogHandler;
    crow::logger::setHandler(&crowLogHandler);
    crow::logger::setLogLevel(crow::LogLevel::Warning);

    uint16_t port = config.server.port;

    std::string dbConnStr = config.db.get_connection_string();
    database::ConnectionPool dbPool(dbConnStr, 10);

    database::UserRepository userRepo(dbPool);
    database::ChatRepository chatRepo(dbPool);
    database::MessageRepository messageRepo(dbPool);

    service::AuthService authService(userRepo);
    service::ChatService chatService(chatRepo, messageRepo);

    transport::ws::WsConnectionManager wsManager;
    transport::ws::WsMessageHandler wsHandler(wsManager, messageRepo, &chatRepo);

    transport::AppType app;
    std::string corsOrigin = config.server.cors_allowed_origins;

    transport::http::HttpRouter::registerRoutes(app, authService, chatService, userRepo, &wsManager);
    transport::ws::WsRouter::registerRoutes(app, wsManager, wsHandler);

    CROW_ROUTE(app, "/")([]() {
        return transport::http::jsonResponse(200, {
            {"status", "online"},
            {"service", "messenger-backend"}
        });
    });

    auto healthHandler = [&dbPool]() {
        try {
            auto connHandle = dbPool.acquire();
            if (connHandle->is_open()) {
                return transport::http::jsonResponse(200, {
                    {"status", "healthy"},
                    {"database", "connected"}
                });
            }
        } catch (const std::exception& e) {
            return transport::http::jsonResponse(503, {
                {"status", "unhealthy"},
                {"database", "disconnected"},
                {"error", e.what()}
            });
        }
        return transport::http::jsonResponse(503, {
            {"status", "unhealthy"},
            {"database", "disconnected"}
        });
    };

    CROW_ROUTE(app, "/health")(healthHandler);
    CROW_ROUTE(app, "/api/health")(healthHandler);

    CROW_ROUTE(app, "/<path>")
        .methods(crow::HTTPMethod::OPTIONS)([corsOrigin](const std::string&) {
            crow::response resp(204);
            resp.add_header("Access-Control-Allow-Origin", corsOrigin);
            resp.add_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
            resp.add_header("Access-Control-Allow-Headers", "*");
            return resp;
        });

    LOG_INFO("[Server] Listening on {}:{}", config.server.host, port);
    app.port(port).multithreaded().run();
    return 0;
}
