#pragma once

#include <crow.h>
#include <cstdint>
#include "../../../../repository/user/user_repository.h"

namespace transport::http {

    class UserHandler {
    public:
        static void registerRoutes(crow::SimpleApp& app, database::UserRepository& userRepo);
    };

} // namespace transport::http
