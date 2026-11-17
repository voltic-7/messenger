#pragma once

#include <crow.h>
#include "../../../../service/chat/chat_service.h"

namespace transport::ws {
    class WsConnectionManager;
}

namespace transport::http {

    class ChatHandler {
    public:
        static void registerRoutes(crow::SimpleApp& app,
                                   service::ChatService& chatService,
                                   transport::ws::WsConnectionManager* wsManager = nullptr);
    };

} // namespace transport::http