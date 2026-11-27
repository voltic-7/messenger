#pragma once

#include "../../app_type.h"
#include "../../../service/auth/auth_service.h"
#include "../../../service/chat/chat_service.h"
#include "../../../repository/user/user_repository.h"

namespace transport::ws {
    class WsConnectionManager;
}

namespace transport::http {

    class HttpRouter {
    public:
        static void registerRoutes(transport::AppType& app,
                                   service::AuthService& authService,
                                   service::ChatService& chatService,
                                   database::UserRepository& userRepo,
                                   transport::ws::WsConnectionManager* wsManager = nullptr);
    };

} // namespace transport::http
