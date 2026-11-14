#pragma once

#include "crow.h"
#include "../../../../service/auth/auth_service.h"

namespace transport::http {

    class AuthHandler {
    public:
        static void registerRoutes(crow::SimpleApp& app, service::AuthService& authService);
    };

} // namespace transport::http