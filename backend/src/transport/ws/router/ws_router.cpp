#include "ws_router.h"
#include "../../../logger/logger.h"

namespace transport::ws {

    void WsRouter::registerRoutes(crow::SimpleApp& app,
                                   WsConnectionManager& connectionManager,
                                   WsMessageHandler& messageHandler) {

        CROW_WEBSOCKET_ROUTE(app, "/ws")
            .onopen([&connectionManager](crow::websocket::connection& conn) {
                LOG_INFO("[WebSocket] Новое подключение: {}", conn.get_remote_ip());

                // Здесь в будущем можно будет доставать userId (например, из параметров запроса)
                // И регистрировать клиента: connectionManager.addConnection(userId, &conn);
            })
            .onclose([&connectionManager](crow::websocket::connection& conn, const std::string& reason, uint16_t status_code) {
                LOG_WARN("[WebSocket] Клиент отключился (код: {}, причина: {})", status_code, reason);

                // При отключении удаляем клиента из менеджера
                // connectionManager.removeConnection(userId);
            })
            .onmessage([&messageHandler](crow::websocket::connection& conn, const std::string& data, bool is_binary) {
                if (!is_binary) {
                    // Для теста передаем фиксированный ID отправителя = 1
                    int64_t senderId = 1;
                    messageHandler.handleMessage(conn, data, senderId);
                }
            });
    }

} // namespace transport::ws