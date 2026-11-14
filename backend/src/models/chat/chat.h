#pragma once

#include <string>
#include <optional>
#include <vector>
#include "../user/user.h"

namespace models {

    struct ChatMember {
        std::string chat_id;
        std::string user_id;
        std::string joined_at;
    };

    struct Chat {
        std::string id;
        bool is_group = false;
        std::optional<std::string> name;
        std::string created_at;
        std::vector<User> members;
        int unread_count = 0;
    };

} // namespace models