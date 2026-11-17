#include "chat_handler.h"
#include <nlohmann/json.hpp>
#include <chrono>
#include <iomanip>
#include <sstream>
#include "logger/logger.h"
#include "security/crypto/crypto_service.h"
#include "../../../ws/hub/ws_connection_manager.h"

using json = nlohmann::json;

namespace transport::http {

    namespace {
        std::string getUserIdFromAuthHeader(const crow::request& req) {
            std::string authHeader = req.get_header_value("Authorization");
            if (authHeader.rfind("Bearer ", 0) == 0) {
                std::string token = authHeader.substr(7);
                return security::CryptoService::verifyToken(token);
            }
            return "";
        }

        std::string currentUtcIsoTimestamp() {
            auto now = std::chrono::system_clock::now();
            auto in_time_t = std::chrono::system_clock::to_time_t(now);
            std::stringstream ss;
            ss << std::put_time(std::gmtime(&in_time_t), "%Y-%m-%dT%H:%M:%SZ");
            return ss.str();
        }
    }

    void ChatHandler::registerRoutes(crow::SimpleApp& app,
                                   service::ChatService& chatService,
                                   transport::ws::WsConnectionManager* wsManager) {

        // 1. Получение списка чатов текущего пользователя: GET /api/chats
        CROW_ROUTE(app, "/api/chats")
            .methods(crow::HTTPMethod::GET)([&chatService](const crow::request& req) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        crow::response response(crow::status::UNAUTHORIZED, "{\"error\": \"Unauthorized\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    auto chats = chatService.getUserChats(currentUserId);

                    json res = json::array();
                    for (const auto& c : chats) {
                        json item;
                        item["id"] = c.id;
                        item["chat_id"] = c.id;
                        item["isGroup"] = c.isGroup;
                        item["is_group"] = c.isGroup;
                        item["name"] = c.name;
                        item["createdAt"] = c.createdAt;
                        item["created_at"] = c.createdAt;
                        item["unreadCount"] = 0;

                        json members = json::array();
                        for (const auto& m : c.members) {
                            members.push_back({
                                {"id", m.userId},
                                {"userId", m.userId},
                                {"username", m.username},
                                {"publicKey", m.publicKey}
                            });
                        }
                        item["members"] = members;

                        if (!c.lastMessageContent.empty()) {
                            item["lastMessage"] = {
                                {"id", c.lastMessageId},
                                {"senderId", c.lastMessageSenderId},
                                {"sender_id", c.lastMessageSenderId},
                                {"senderUsername", c.lastMessageSenderUsername},
                                {"sender_username", c.lastMessageSenderUsername},
                                {"content", c.lastMessageContent},
                                {"encryptedContent", c.lastMessageContent},
                                {"createdAt", c.lastMessageCreatedAt},
                                {"created_at", c.lastMessageCreatedAt},
                                {"isRead", c.lastMessageIsRead},
                                {"is_read", c.lastMessageIsRead}
                            };
                        }

                        res.push_back(item);
                    }

                    crow::response response(res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;

                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка получения списка чатов: {}", e.what());
                    crow::response response(crow::status::INTERNAL_SERVER_ERROR, "{\"error\": \"Internal server error\"}");
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });

        // 2. Создание нового чата: POST /api/chats
        CROW_ROUTE(app, "/api/chats")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req) {
                try {
                    auto body = json::parse(req.body);
                    std::string currentUserId = getUserIdFromAuthHeader(req);

                    std::vector<std::string> userIds;
                    if (body.contains("user_ids") && body["user_ids"].is_array()) {
                        for (const auto& val : body["user_ids"]) {
                            if (val.is_string()) userIds.push_back(val.get<std::string>());
                            else if (val.is_number()) userIds.push_back(std::to_string(val.get<int64_t>()));
                        }
                    } else if (body.contains("memberIds") && body["memberIds"].is_array()) {
                        for (const auto& val : body["memberIds"]) {
                            if (val.is_string()) userIds.push_back(val.get<std::string>());
                            else if (val.is_number()) userIds.push_back(std::to_string(val.get<int64_t>()));
                        }
                    }

                    // Если есть текущий авторизованный пользователь, гарантируем его участие
                    if (!currentUserId.empty()) {
                        bool found = false;
                        for (const auto& u : userIds) {
                            if (u == currentUserId) { found = true; break; }
                        }
                        if (!found) userIds.push_back(currentUserId);
                    }

                    bool isGroup = body.value("isGroup", body.value("is_group", userIds.size() > 2));
                    std::string name = body.value("name", "");

                    std::string chatId = chatService.createChat(userIds, isGroup, name);
                    if (chatId.empty()) {
                        crow::response response(crow::status::INTERNAL_SERVER_ERROR, "{\"error\": \"Failed to create chat in DB\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    json res;
                    res["id"] = chatId;
                    res["chat_id"] = chatId;
                    res["isGroup"] = isGroup;
                    res["is_group"] = isGroup;
                    res["name"] = name;
                    res["status"] = "success";
                    res["members"] = json::array();

                    if (!currentUserId.empty()) {
                        auto userChats = chatService.getUserChats(currentUserId);
                        for (const auto& c : userChats) {
                            if (c.id == chatId) {
                                json members = json::array();
                                for (const auto& m : c.members) {
                                    members.push_back({
                                        {"id", m.userId},
                                        {"userId", m.userId},
                                        {"username", m.username},
                                        {"publicKey", m.publicKey}
                                    });
                                }
                                res["members"] = members;
                                res["createdAt"] = c.createdAt;
                                res["created_at"] = c.createdAt;
                                break;
                            }
                        }
                    }

                    if (wsManager && isGroup) {
                        json chatNotice;
                        chatNotice["type"] = "chat.created";
                        chatNotice["payload"] = res;
                        std::string noticePayload = chatNotice.dump();
                        for (const auto& memberId : userIds) {
                            if (memberId != currentUserId) {
                                wsManager->sendToUser(memberId, noticePayload);
                            }
                        }
                    }

                    crow::response response(crow::status::CREATED, res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;

                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка создания чата: {}", e.what());

                    json err;
                    err["error"] = "Invalid request format";
                    crow::response response(crow::status::BAD_REQUEST, err.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });

        // 3. Получение истории сообщений чата: GET /api/chats/<string>/messages
        CROW_ROUTE(app, "/api/chats/<string>/messages")
            .methods(crow::HTTPMethod::GET)([&chatService](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        crow::response response(crow::status::UNAUTHORIZED, "{\"error\": \"Unauthorized\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        crow::response response(crow::status::FORBIDDEN, "{\"error\": \"Forbidden: not a chat member\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    int limit = 50;
                    if (const char* limitParam = req.url_params.get("limit")) {
                        try {
                            int parsed = std::stoi(limitParam);
                            if (parsed > 0 && parsed <= 100) {
                                limit = parsed;
                            }
                        } catch (...) {}
                    }

                    std::string before;
                    if (const char* beforeParam = req.url_params.get("before")) {
                        before = beforeParam;
                    }

                    auto messages = chatService.getChatHistory(chatId, limit, before);

                    json res = json::array();
                    for (const auto& msg : messages) {
                        json m;
                        m["id"] = msg.id;
                        m["message_id"] = msg.id;
                        m["sender_id"] = msg.senderId;
                        m["senderId"] = msg.senderId;
                        m["senderUsername"] = msg.senderUsername;
                        m["sender_username"] = msg.senderUsername;
                        m["chat_id"] = msg.chatId;
                        m["chatId"] = msg.chatId;
                        m["content"] = msg.content;
                        m["created_at"] = msg.createdAt;
                        m["createdAt"] = msg.createdAt;
                        m["isRead"] = msg.isRead;
                        m["is_read"] = msg.isRead;
                        m["status"] = msg.isRead ? "read" : "sent";
                        res.push_back(m);
                    }

                    crow::response response(res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;

                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка получения истории сообщений чата {}: {}", chatId, e.what());

                    json err;
                    err["error"] = "Internal server error";
                    crow::response response(crow::status::INTERNAL_SERVER_ERROR, err.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });

        // 4. Отправка сообщения по HTTP: POST /api/chats/<string>/messages
        CROW_ROUTE(app, "/api/chats/<string>/messages")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        crow::response response(crow::status::UNAUTHORIZED, "{\"error\": \"Unauthorized\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        crow::response response(crow::status::FORBIDDEN, "{\"error\": \"Forbidden: not a chat member\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    auto body = json::parse(req.body);
                    std::string content = body.value("content", body.value("encryptedContent", ""));

                    std::string msgId = chatService.saveMessage(currentUserId, chatId, content);
                    std::string createdAt = currentUtcIsoTimestamp();

                    std::string senderUsername = "";
                    auto chatMembers = chatService.getChatMembers(chatId);
                    for (const auto& m : chatMembers) {
                        if (m.userId == currentUserId) {
                            senderUsername = m.username;
                            break;
                        }
                    }

                    json res;
                    res["id"] = msgId;
                    res["chatId"] = chatId;
                    res["senderId"] = currentUserId;
                    res["senderUsername"] = senderUsername;
                    res["sender_username"] = senderUsername;
                    res["content"] = content;
                    res["status"] = "sent";
                    res["createdAt"] = createdAt;
                    res["created_at"] = createdAt;

                    if (wsManager) {
                        auto memberIds = chatService.getChatMemberIds(chatId);
                        json outgoingWs;
                        outgoingWs["type"] = "message";
                        outgoingWs["payload"] = {
                            {"id", msgId},
                            {"message_id", msgId},
                            {"chatId", chatId},
                            {"chat_id", chatId},
                            {"senderId", currentUserId},
                            {"from_user_id", currentUserId},
                            {"senderUsername", senderUsername},
                            {"sender_username", senderUsername},
                            {"content", content},
                            {"isRead", false},
                            {"createdAt", createdAt},
                            {"created_at", createdAt}
                        };
                        std::string wsPayload = outgoingWs.dump();
                        for (const auto& memberId : memberIds) {
                            if (memberId != currentUserId) {
                                wsManager->sendToUser(memberId, wsPayload);
                            }
                        }
                    }

                    crow::response response(crow::status::CREATED, res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка отправки сообщения в чат {}: {}", chatId, e.what());
                    crow::response response(crow::status::BAD_REQUEST, "{\"error\": \"Bad request\"}");
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });

        // 5. Отметка сообщений прочитанными: POST /api/chats/<string>/read
        CROW_ROUTE(app, "/api/chats/<string>/read")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        crow::response response(crow::status::UNAUTHORIZED, "{\"error\": \"Unauthorized\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        crow::response response(crow::status::FORBIDDEN, "{\"error\": \"Forbidden: not a chat member\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    std::string messageId = "";
                    if (!req.body.empty()) {
                        try {
                            auto body = json::parse(req.body);
                            messageId = body.value("messageId", body.value("message_id", ""));
                        } catch (...) {}
                    }

                    auto readPairs = chatService.markMessagesAsRead(chatId, currentUserId, messageId);

                    if (wsManager && !readPairs.empty()) {
                        for (const auto& pair : readPairs) {
                            const std::string& readMsgId = pair.first;
                            const std::string& originalSenderId = pair.second;
                            if (!originalSenderId.empty()) {
                                json readNotice;
                                readNotice["type"] = "chat.message_read";
                                readNotice["payload"] = {
                                    {"chatId", chatId},
                                    {"chat_id", chatId},
                                    {"messageId", readMsgId},
                                    {"message_id", readMsgId},
                                    {"readerId", currentUserId},
                                    {"reader_id", currentUserId}
                                };
                                wsManager->sendToUser(originalSenderId, readNotice.dump());
                            }
                        }
                    }

                    json res;
                    res["success"] = true;
                    res["chatId"] = chatId;
                    res["markedCount"] = readPairs.size();

                    crow::response response(crow::status::OK, res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка отметки сообщений прочитанными в чате {}: {}", chatId, e.what());
                    crow::response response(crow::status::INTERNAL_SERVER_ERROR, "{\"error\": \"Internal server error\"}");
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });

        // 6. Добавление участников в групповой чат: POST /api/chats/<string>/members
        CROW_ROUTE(app, "/api/chats/<string>/members")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        crow::response response(crow::status::UNAUTHORIZED, "{\"error\": \"Unauthorized\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        crow::response response(crow::status::FORBIDDEN, "{\"error\": \"Forbidden: not a chat member\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    if (!chatService.isGroupChat(chatId)) {
                        crow::response response(crow::status::BAD_REQUEST, "{\"error\": \"Only group chats support adding members\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    auto body = json::parse(req.body);
                    std::vector<std::string> userIds;
                    if (body.contains("userIds") && body["userIds"].is_array()) {
                        for (const auto& val : body["userIds"]) {
                            if (val.is_string()) userIds.push_back(val.get<std::string>());
                            else if (val.is_number()) userIds.push_back(std::to_string(val.get<int64_t>()));
                        }
                    } else if (body.contains("memberIds") && body["memberIds"].is_array()) {
                        for (const auto& val : body["memberIds"]) {
                            if (val.is_string()) userIds.push_back(val.get<std::string>());
                            else if (val.is_number()) userIds.push_back(std::to_string(val.get<int64_t>()));
                        }
                    } else if (body.contains("userId") && body["userId"].is_string()) {
                        userIds.push_back(body["userId"].get<std::string>());
                    }

                    if (userIds.empty()) {
                        crow::response response(crow::status::BAD_REQUEST, "{\"error\": \"userIds cannot be empty\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    bool added = chatService.addMembers(chatId, currentUserId, userIds);
                    if (!added) {
                        crow::response response(crow::status::INTERNAL_SERVER_ERROR, "{\"error\": \"Failed to add members\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    auto updatedMembers = chatService.getChatMembers(chatId);
                    json membersJson = json::array();
                    for (const auto& m : updatedMembers) {
                        membersJson.push_back({
                            {"id", m.userId},
                            {"userId", m.userId},
                            {"username", m.username},
                            {"publicKey", m.publicKey}
                        });
                    }

                    std::string groupName = "";
                    std::string createdAt = currentUtcIsoTimestamp();
                    auto userChats = chatService.getUserChats(currentUserId);
                    for (const auto& c : userChats) {
                        if (c.id == chatId) {
                            groupName = c.name;
                            createdAt = c.createdAt;
                            break;
                        }
                    }

                    json res;
                    res["id"] = chatId;
                    res["chatId"] = chatId;
                    res["isGroup"] = true;
                    res["is_group"] = true;
                    res["name"] = groupName;
                    res["createdAt"] = createdAt;
                    res["created_at"] = createdAt;
                    res["members"] = membersJson;
                    res["status"] = "success";

                    if (wsManager) {
                        json chatNotice;
                        chatNotice["type"] = "chat.created";
                        chatNotice["payload"] = res;
                        std::string noticePayload = chatNotice.dump();
                        for (const auto& newUid : userIds) {
                            if (newUid != currentUserId) {
                                wsManager->sendToUser(newUid, noticePayload);
                            }
                        }

                        json updateNotice;
                        updateNotice["type"] = "chat.members_updated";
                        updateNotice["payload"] = {
                            {"chatId", chatId},
                            {"chat_id", chatId},
                            {"members", membersJson}
                        };
                        std::string updatePayload = updateNotice.dump();
                        for (const auto& m : updatedMembers) {
                            wsManager->sendToUser(m.userId, updatePayload);
                        }
                    }

                    crow::response response(crow::status::OK, res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка добавления участников в чат {}: {}", chatId, e.what());
                    crow::response response(crow::status::INTERNAL_SERVER_ERROR, "{\"error\": \"Internal server error\"}");
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });

        // 7. Синхронизация recipientKeys для сообщений чата: POST /api/chats/<string>/messages/sync-keys
        CROW_ROUTE(app, "/api/chats/<string>/messages/sync-keys")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        crow::response response(crow::status::UNAUTHORIZED, "{\"error\": \"Unauthorized\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        crow::response response(crow::status::FORBIDDEN, "{\"error\": \"Forbidden: not a chat member\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    auto body = json::parse(req.body);
                    std::vector<database::RecipientKeyUpdate> updates;

                    auto extractUpdates = [&](const json& arr) {
                        for (const auto& item : arr) {
                            if (!item.is_object()) continue;
                            database::RecipientKeyUpdate u;
                            u.messageId = item.value("messageId", item.value("message_id", ""));
                            u.userId = item.value("userId", item.value("user_id", ""));
                            u.wrappedKey = item.value("wrappedKey", item.value("wrapped_key", ""));
                            if (!u.messageId.empty() && !u.userId.empty() && !u.wrappedKey.empty()) {
                                updates.push_back(std::move(u));
                            }
                        }
                    };

                    if (body.contains("updates") && body["updates"].is_array()) {
                        extractUpdates(body["updates"]);
                    } else if (body.contains("keys") && body["keys"].is_array()) {
                        extractUpdates(body["keys"]);
                    } else if (body.is_array()) {
                        extractUpdates(body);
                    }

                    int updatedCount = chatService.syncMessageKeys(chatId, currentUserId, updates);
                    if (updatedCount < 0) {
                        crow::response response(crow::status::FORBIDDEN, "{\"error\": \"Forbidden\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    if (wsManager && updatedCount > 0) {
                        auto memberIds = chatService.getChatMemberIds(chatId);
                        json syncNotice;
                        syncNotice["type"] = "chat.keys_synced";
                        syncNotice["payload"] = {
                            {"chatId", chatId},
                            {"chat_id", chatId},
                            {"updatedCount", updatedCount}
                        };
                        std::string syncPayload = syncNotice.dump();
                        for (const auto& memberId : memberIds) {
                            wsManager->sendToUser(memberId, syncPayload);
                        }
                    }

                    json res;
                    res["success"] = true;
                    res["chatId"] = chatId;
                    res["updatedCount"] = updatedCount;

                    crow::response response(crow::status::OK, res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка синхронизации ключей в чате {}: {}", chatId, e.what());
                    crow::response response(crow::status::BAD_REQUEST, "{\"error\": \"Invalid request format\"}");
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });
    }

} // namespace transport::http
