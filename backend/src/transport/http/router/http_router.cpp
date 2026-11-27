#include "http_router.h"
#include "../handlers/auth/auth_handler.h"
#include "../handlers/chat/chat_handler.h"
#include "../handlers/user/user_handler.h"

namespace transport::http {

    void HttpRouter::registerRoutes(transport::AppType& app,
                                   service::AuthService& authService,
                                   service::ChatService& chatService,
                                   database::UserRepository& userRepo,
                                   transport::ws::WsConnectionManager* wsManager) {

        AuthHandler::registerRoutes(app, authService, userRepo);
        ChatHandler::registerRoutes(app, chatService, wsManager);
        UserHandler::registerRoutes(app, userRepo);

    }

} // namespace transport::http
