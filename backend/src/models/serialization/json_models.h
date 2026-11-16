#pragma once

#include <nlohmann/json.hpp>
#include "../user/user.h"
#include "../chat/chat.h"
#include "../message/message.h"

namespace models {

    // Сериализация User
    inline void to_json(nlohmann::json& j, const User& u) {
        j = nlohmann::json{
            {"id", u.id},
            {"username", u.username},
            {"publicKey", u.public_key.has_value() ? nlohmann::json(u.public_key.value()) : nlohmann::json(nullptr)},
            {"createdAt", u.created_at}
        };
    }

    // Сериализация Chat
    inline void to_json(nlohmann::json& j, const Chat& c) {
        j = nlohmann::json{
            {"id", c.id},
            {"isGroup", c.is_group},
            {"name", c.name.has_value() ? nlohmann::json(c.name.value()) : nlohmann::json(nullptr)},
            {"createdAt", c.created_at},
            {"members", c.members},
            {"unreadCount", c.unread_count}
        };
    }

    // Сериализация Message
    inline void to_json(nlohmann::json& j, const Message& m) {
        j = nlohmann::json{
            {"id", m.id},
            {"chatId", m.chat_id},
            {"senderId", m.sender_id.has_value() ? nlohmann::json(m.sender_id.value()) : nlohmann::json(nullptr)},
            {"senderUsername", m.sender_username.has_value() ? nlohmann::json(m.sender_username.value()) : nlohmann::json("Удаленный автор")},
            {"content", m.content},
            {"createdAt", m.created_at},
            {"isRead", m.is_read}
        };
    }

} // namespace models