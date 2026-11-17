#pragma once

#include <crow.h>
#include "../../../service/auth/auth_service.h"
#include "../../../service/chat/chat_service.h"
#include "../../../repository/user/user_repository.h"

namespace transport::ws {
    class WsConnectionManager;
}

namespace transport::http {

    class HttpRouter {
    public:
        // Регистрация всех HTTP-маршрутов приложения
        static void registerRoutes(crow::SimpleApp& app,
                                   service::AuthService& authService,
                                   service::ChatService& chatService,
                                   database::UserRepository& userRepo,
                                   transport::ws::WsConnectionManager* wsManager = nullptr);
    };

} // namespace transport::http
