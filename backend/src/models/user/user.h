#pragma once
#include <string>
#include <optional>

namespace models {

    struct User {
        std::string id;
        std::string username;
        std::string password_hash;
        std::optional<std::string> public_key;
        std::string created_at;
    };

} // namespace models