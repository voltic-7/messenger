#pragma once

#include <crow.h>
#include "../../../../service/chat/chat_service.h"

namespace transport::http {

    class ChatHandler {
    public:
        static void registerRoutes(crow::SimpleApp& app, service::ChatService& chatService);
    };

} // namespace transport::http