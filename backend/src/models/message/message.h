#pragma once

#include <string>
#include <optional>

namespace models {

    struct Message {
        std::string id;
        std::string chat_id;
        std::optional<std::string> sender_id;
        std::optional<std::string> sender_username;
        std::string content;
        std::string created_at;
        bool is_read = false;
    };

} // namespace models