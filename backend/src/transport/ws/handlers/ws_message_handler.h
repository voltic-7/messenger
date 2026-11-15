#pragma once

#include "crow.h"
#include "../hub/ws_connection_manager.h"
#include <string>

namespace transport::ws {

    class WsMessageHandler {
    public:
        // Конструктор принимает ссылку на менеджер соединений
        explicit WsMessageHandler(WsConnectionManager& connectionManager);

        // Метод, который вызывается при получении сообщения от клиента
        void handleMessage(crow::websocket::connection& conn, const std::string& data, int64_t senderUserId);

    private:
        WsConnectionManager& connectionManager_;
    };

} // namespace transport::ws