#pragma once

#include "../../app_type.h"
#include "../hub/ws_connection_manager.h"
#include "../handlers/ws_message_handler.h"

namespace transport::ws {

    class WsRouter {
    public:
        static void registerRoutes(transport::AppType& app,
                                   WsConnectionManager& connectionManager,
                                   WsMessageHandler& messageHandler);
    };

} // namespace transport::ws
