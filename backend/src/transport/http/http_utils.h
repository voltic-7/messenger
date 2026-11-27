#pragma once

#include <crow.h>
#include <nlohmann/json.hpp>
#include "config/config.h"
#include "security/crypto/crypto_service.h"
#include "repository/user/user_repository.h"
#include "repository/chat/chat_repository.h"
#include "repository/message/message_repository.h"

namespace transport::http {

    inline crow::response jsonResponse(int status, const nlohmann::json& body) {
        crow::response resp(status, body.dump());
        resp.add_header("Content-Type", "application/json");
        resp.add_header("Access-Control-Allow-Origin", GetConfig().server.cors_allowed_origins);
        return resp;
    }

    inline crow::response errorResponse(int status, const std::string& message) {
        return jsonResponse(status, nlohmann::json{{"error", message}});
    }

    inline std::string getUserIdFromAuthHeader(const crow::request& req) {
        std::string authHeader = req.get_header_value("Authorization");
        if (authHeader.rfind("Bearer ", 0) == 0) {
            return security::CryptoService::verifyToken(authHeader.substr(7));
        }
        return "";
    }

    inline nlohmann::json userToJson(const database::UserRecord& u) {
        return {
            {"id", u.id},
            {"username", u.username},
            {"publicKey", u.publicKey},
            {"createdAt", u.createdAt}
        };
    }

    inline nlohmann::json memberToJson(const database::ChatMemberInfo& m) {
        return {
            {"id", m.userId},
            {"userId", m.userId},
            {"username", m.username},
            {"publicKey", m.publicKey}
        };
    }

    inline nlohmann::json membersToJson(const std::vector<database::ChatMemberInfo>& members) {
        nlohmann::json arr = nlohmann::json::array();
        for (const auto& m : members) {
            arr.push_back(memberToJson(m));
        }
        return arr;
    }

    inline nlohmann::json messageToJson(const database::MessageModel& msg) {
        return {
            {"id", msg.id},
            {"senderId", msg.senderId},
            {"senderUsername", msg.senderUsername},
            {"chatId", msg.chatId},
            {"content", msg.content},
            {"createdAt", msg.createdAt},
            {"isRead", msg.isRead},
            {"status", msg.isRead ? "read" : "sent"}
        };
    }

    inline nlohmann::json chatToJson(const database::ChatRecord& c) {
        nlohmann::json item = {
            {"id", c.id},
            {"isGroup", c.isGroup},
            {"name", c.name},
            {"createdAt", c.createdAt},
            {"unreadCount", c.unreadCount},
            {"members", membersToJson(c.members)}
        };
        if (!c.lastMessageContent.empty()) {
            item["lastMessage"] = {
                {"id", c.lastMessageId},
                {"senderId", c.lastMessageSenderId},
                {"senderUsername", c.lastMessageSenderUsername},
                {"content", c.lastMessageContent},
                {"createdAt", c.lastMessageCreatedAt},
                {"isRead", c.lastMessageIsRead}
            };
        }
        return item;
    }

} // namespace transport::http
