#include "http_router.h"
#include "../handlers/auth/auth_handler.h"
#include "../handlers/chat/chat_handler.h"
#include "../handlers/user/user_handler.h"

namespace transport::http {

    void HttpRouter::registerRoutes(crow::SimpleApp& app,
                                   service::AuthService& authService,
                                   service::ChatService& chatService,
                                   database::UserRepository& userRepo,
                                   transport::ws::WsConnectionManager* wsManager) {

        // 1. Регистрируем маршруты авторизации (/api/auth/register, /api/auth/login, /api/auth/me)
        AuthHandler::registerRoutes(app, authService, userRepo);

        // 2. Регистрируем маршруты для работы с чатами (/api/chats)
        ChatHandler::registerRoutes(app, chatService, wsManager);

        // 3. Регистрируем маршруты для работы с пользователями (/api/users/<int>)
        UserHandler::registerRoutes(app, userRepo);

    }

} // namespace transport::http
