#pragma once

#include "../../../app_type.h"
#include "../../../../repository/user/user_repository.h"

namespace transport::http {

    class UserHandler {
    public:
        static void registerRoutes(transport::AppType& app, database::UserRepository& userRepo);
    };

} // namespace transport::http
