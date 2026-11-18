#pragma once

#include <string>
#include <optional>
#include "../../repository/user/user_repository.h"

namespace service {

    struct AuthResult {
        std::string token;
        std::string userId;
        std::string username;
        std::string publicKey;
        std::string encryptedPrivateKey;
    };

    struct LoginResult {
        bool success{false};
        std::string error;
        std::optional<AuthResult> data;
    };

    class AuthService {
    private:
        database::UserRepository& userRepo_;

    public:
        explicit AuthService(database::UserRepository& userRepo);

        std::string registerUser(const std::string& username, const std::string& password, const std::string& publicKey, const std::string& encryptedPrivateKey = "", std::string* outUserId = nullptr);
        LoginResult loginUser(const std::string& username, const std::string& password);
    };

} // namespace service
