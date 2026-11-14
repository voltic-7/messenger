#pragma once

#include <string>
#include <optional>
#include "../../repository/user/user_repository.h"

namespace service {

    struct AuthResult {
        std::string token;
        int userId;
        std::string username;
    };

    class AuthService {
    private:
        database::UserRepository& userRepo_; // Используем namespace database

    public:
        explicit AuthService(database::UserRepository& userRepo);

        std::string registerUser(const std::string& username, const std::string& password, const std::string& publicKey);
        std::optional<AuthResult> loginUser(const std::string& username, const std::string& password);
    };

} // namespace service