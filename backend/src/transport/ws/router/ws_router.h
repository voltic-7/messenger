#pragma once

#include "crow.h"
#include "../hub/ws_connection_manager.h"
#include "../handlers/ws_message_handler.h"

namespace transport::ws {

    class WsRouter {
    public:
        // Регистрация WebSocket маршрута в приложении Crow
        static void registerRoutes(crow::SimpleApp& app,
                                   WsConnectionManager& connectionManager,
                                   WsMessageHandler& messageHandler);
    };

} // namespace transport::ws