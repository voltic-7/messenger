#include "ws_router.h"
#include "logger/logger.h"

namespace transport::ws {

    void WsRouter::registerRoutes(crow::SimpleApp& app,
                                   WsConnectionManager& connectionManager,
                                   WsMessageHandler& messageHandler) {

        CROW_WEBSOCKET_ROUTE(app, "/ws")
            .onopen([&connectionManager](crow::websocket::connection& conn) {
                LOG_INFO("[WebSocket] Новое подключение: {}", conn.get_remote_ip());
            })
            .onclose([&connectionManager](crow::websocket::connection& conn, const std::string& reason, uint16_t status_code) {
                LOG_WARN("[WebSocket] Клиент отключился (код: {}, причина: {})", status_code, reason);
                connectionManager.removeConnectionByConn(&conn);
            })
            .onmessage([&connectionManager, &messageHandler](crow::websocket::connection& conn, const std::string& data, bool is_binary) {
                if (!is_binary) {
                    std::string senderId = connectionManager.getUserIdByConn(&conn);
                    messageHandler.handleMessage(conn, data, senderId);
                }
            });
    }

} // namespace transport::ws
