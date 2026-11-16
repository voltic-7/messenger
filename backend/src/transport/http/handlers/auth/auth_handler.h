#pragma once

#include "crow.h"
#include "../../../../service/auth/auth_service.h"
#include "../../../../repository/user/user_repository.h"

namespace transport::http {

    class AuthHandler {
    public:
        static void registerRoutes(crow::SimpleApp& app, service::AuthService& authService, database::UserRepository& userRepo);
    };

} // namespace transport::http