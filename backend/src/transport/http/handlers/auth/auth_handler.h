#pragma once

#include "../../../app_type.h"
#include "../../../../service/auth/auth_service.h"
#include "../../../../repository/user/user_repository.h"

namespace transport::http {

    class AuthHandler {
    public:
        static void registerRoutes(transport::AppType& app, service::AuthService& authService, database::UserRepository& userRepo);
    };

} // namespace transport::http
