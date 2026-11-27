#include "chat_handler.h"
#include "transport/http/http_utils.h"
#include "logger/logger.h"
#include "../../../ws/hub/ws_connection_manager.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace transport::http {

    namespace {
        void extractIdArray(const json& arr, std::vector<std::string>& out) {
            for (const auto& val : arr) {
                if (val.is_string()) {
                    out.push_back(val.get<std::string>());
                } else if (val.is_number()) {
                    out.push_back(std::to_string(val.get<int64_t>()));
                }
            }
        }
    }

    void ChatHandler::registerRoutes(transport::AppType& app,
                                   service::ChatService& chatService,
                                   transport::ws::WsConnectionManager* wsManager) {

        CROW_ROUTE(app, "/api/chats")
            .methods(crow::HTTPMethod::GET)([&chatService](const crow::request& req) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        return errorResponse(401, "Unauthorized");
                    }

                    auto chats = chatService.getUserChats(currentUserId);
                    json res = json::array();
                    for (const auto& c : chats) {
                        res.push_back(chatToJson(c));
                    }
                    return jsonResponse(200, res);
                } catch (const std::exception& e) {
                    LOG_ERROR("[Chat] Get chat list failed error=\"{}\"", e.what());
                    return errorResponse(500, "Internal server error");
                }
            });

        CROW_ROUTE(app, "/api/chats")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req) {
                try {
                    auto body = json::parse(req.body);
                    std::string currentUserId = getUserIdFromAuthHeader(req);

                    std::vector<std::string> userIds;
                    if (body.contains("memberIds") && body["memberIds"].is_array()) {
                        extractIdArray(body["memberIds"], userIds);
                    } else if (body.contains("user_ids") && body["user_ids"].is_array()) {
                        extractIdArray(body["user_ids"], userIds);
                    }

                    if (!currentUserId.empty()) {
                        bool found = false;
                        for (const auto& u : userIds) {
                            if (u == currentUserId) { found = true; break; }
                        }
                        if (!found) userIds.push_back(currentUserId);
                    }

                    if (userIds.empty()) {
                        return errorResponse(400, "No chat members specified");
                    }

                    bool isGroup = body.value("isGroup", body.value("is_group", userIds.size() > 2));
                    std::string name = body.value("name", "");

                    std::string chatId = chatService.createChat(userIds, isGroup, name);
                    if (chatId.empty()) {
                        return errorResponse(500, "Failed to create chat in DB");
                    }

                    auto chatOpt = chatService.getChatById(chatId);
                    json res;
                    if (chatOpt.has_value()) {
                        res = chatToJson(*chatOpt);
                    } else {
                        res = {
                            {"id", chatId},
                            {"isGroup", isGroup},
                            {"name", name},
                            {"members", json::array()}
                        };
                    }

                    bool actualGroup = res.value("isGroup", isGroup);
                    LOG_INFO("[Chat] Ready chat={} group={} members={}", chatId, actualGroup, res["members"].size());

                    if (wsManager && actualGroup) {
                        json chatNotice = {
                            {"type", "chat.created"},
                            {"payload", res}
                        };
                        std::string noticePayload = chatNotice.dump();
                        for (const auto& memberId : userIds) {
                            if (memberId != currentUserId) {
                                wsManager->sendToUser(memberId, noticePayload);
                            }
                        }
                    }

                    return jsonResponse(201, res);

                } catch (const std::exception& e) {
                    LOG_WARN("[Chat] Create chat failed error=\"{}\"", e.what());
                    return errorResponse(400, "Invalid request format");
                }
            });

        CROW_ROUTE(app, "/api/chats/<string>/messages")
            .methods(crow::HTTPMethod::GET)([&chatService](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        return errorResponse(401, "Unauthorized");
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        return errorResponse(403, "Forbidden: not a chat member");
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
                        res.push_back(messageToJson(msg));
                    }
                    return jsonResponse(200, res);

                } catch (const std::exception& e) {
                    LOG_ERROR("[Chat] Get history failed chat={} error=\"{}\"", chatId, e.what());
                    return errorResponse(500, "Internal server error");
                }
            });

        CROW_ROUTE(app, "/api/chats/<string>/messages")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        return errorResponse(401, "Unauthorized");
                    }

                    auto body = json::parse(req.body);
                    std::string content = body.value("content", body.value("encryptedContent", ""));
                    if (content.empty()) {
                        return errorResponse(400, "Message content cannot be empty");
                    }

                    auto chatOpt = chatService.getChatById(chatId);
                    if (!chatOpt.has_value()) {
                        return errorResponse(403, "Forbidden: not a chat member");
                    }

                    bool isMember = false;
                    std::string senderUsername;
                    for (const auto& m : chatOpt->members) {
                        if (m.userId == currentUserId) {
                            isMember = true;
                            senderUsername = m.username;
                            break;
                        }
                    }
                    if (!isMember) {
                        return errorResponse(403, "Forbidden: not a chat member");
                    }

                    auto savedOpt = chatService.saveMessage(currentUserId, chatId, content);
                    if (!savedOpt.has_value()) {
                        return errorResponse(500, "Failed to save message");
                    }

                    LOG_INFO("[Chat] Message sent via HTTP msg={} chat={} sender={}", savedOpt->id, chatId, currentUserId);

                    json res = {
                        {"id", savedOpt->id},
                        {"chatId", chatId},
                        {"isGroup", chatOpt->isGroup},
                        {"senderId", currentUserId},
                        {"senderUsername", senderUsername},
                        {"content", content},
                        {"isRead", false},
                        {"status", "sent"},
                        {"createdAt", savedOpt->createdAt}
                    };

                    if (wsManager) {
                        json outgoingWs = {
                            {"type", "message"},
                            {"payload", res}
                        };
                        std::string wsPayload = outgoingWs.dump();
                        for (const auto& m : chatOpt->members) {
                            if (m.userId != currentUserId) {
                                wsManager->sendToUser(m.userId, wsPayload);
                            }
                        }
                    }

                    return jsonResponse(201, res);
                } catch (const std::exception& e) {
                    LOG_WARN("[Chat] HTTP send failed chat={} error=\"{}\"", chatId, e.what());
                    return errorResponse(400, "Bad request");
                }
            });

        CROW_ROUTE(app, "/api/chats/<string>/read")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        return errorResponse(401, "Unauthorized");
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        return errorResponse(403, "Forbidden: not a chat member");
                    }

                    std::string messageId;
                    if (!req.body.empty()) {
                        try {
                            auto body = json::parse(req.body);
                            messageId = body.value("messageId", body.value("message_id", ""));
                        } catch (...) {}
                    }

                    auto readPairs = chatService.markMessagesAsRead(chatId, currentUserId, messageId);
                    LOG_DEBUG("[Chat] Marked read chat={} user={} count={}", chatId, currentUserId, readPairs.size());

                    if (wsManager && !readPairs.empty()) {
                        for (const auto& [readMsgId, originalSenderId] : readPairs) {
                            if (!originalSenderId.empty()) {
                                json readNotice = {
                                    {"type", "chat.message_read"},
                                    {"payload", {
                                        {"chatId", chatId},
                                        {"messageId", readMsgId},
                                        {"readerId", currentUserId}
                                    }}
                                };
                                wsManager->sendToUser(originalSenderId, readNotice.dump());
                            }
                        }
                    }

                    return jsonResponse(200, {
                        {"success", true},
                        {"chatId", chatId},
                        {"markedCount", readPairs.size()}
                    });
                } catch (const std::exception& e) {
                    LOG_ERROR("[Chat] Mark read failed chat={} error=\"{}\"", chatId, e.what());
                    return errorResponse(500, "Internal server error");
                }
            });

        CROW_ROUTE(app, "/api/chats/<string>/members")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        return errorResponse(401, "Unauthorized");
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        return errorResponse(403, "Forbidden: not a chat member");
                    }

                    if (!chatService.isGroupChat(chatId)) {
                        return errorResponse(400, "Only group chats support adding members");
                    }

                    auto body = json::parse(req.body);
                    std::vector<std::string> userIds;
                    if (body.contains("userIds") && body["userIds"].is_array()) {
                        extractIdArray(body["userIds"], userIds);
                    } else if (body.contains("memberIds") && body["memberIds"].is_array()) {
                        extractIdArray(body["memberIds"], userIds);
                    } else if (body.contains("userId") && body["userId"].is_string()) {
                        userIds.push_back(body["userId"].get<std::string>());
                    }

                    if (userIds.empty()) {
                        return errorResponse(400, "userIds cannot be empty");
                    }

                    if (!chatService.addMembers(chatId, currentUserId, userIds)) {
                        return errorResponse(500, "Failed to add members");
                    }

                    auto chatOpt = chatService.getChatById(chatId);
                    if (!chatOpt.has_value()) {
                        return errorResponse(404, "Chat not found");
                    }

                    LOG_INFO("[Chat] Members added chat={} added={} by={}", chatId, userIds.size(), currentUserId);

                    json res = chatToJson(*chatOpt);
                    res["status"] = "success";

                    if (wsManager) {
                        json chatNotice = {
                            {"type", "chat.created"},
                            {"payload", res}
                        };
                        std::string noticePayload = chatNotice.dump();
                        for (const auto& newUid : userIds) {
                            if (newUid != currentUserId) {
                                wsManager->sendToUser(newUid, noticePayload);
                            }
                        }

                        json updateNotice = {
                            {"type", "chat.members_updated"},
                            {"payload", {
                                {"chatId", chatId},
                                {"members", res["members"]}
                            }}
                        };
                        std::string updatePayload = updateNotice.dump();
                        for (const auto& m : chatOpt->members) {
                            wsManager->sendToUser(m.userId, updatePayload);
                        }
                    }

                    return jsonResponse(200, res);
                } catch (const std::exception& e) {
                    LOG_ERROR("[Chat] Add members failed chat={} error=\"{}\"", chatId, e.what());
                    return errorResponse(500, "Internal server error");
                }
            });

        CROW_ROUTE(app, "/api/chats/<string>/messages/sync-keys")
            .methods(crow::HTTPMethod::POST)([&chatService, wsManager](const crow::request& req, const std::string& chatId) {
                try {
                    std::string currentUserId = getUserIdFromAuthHeader(req);
                    if (currentUserId.empty()) {
                        return errorResponse(401, "Unauthorized");
                    }

                    if (!chatService.isUserInChat(chatId, currentUserId)) {
                        return errorResponse(403, "Forbidden: not a chat member");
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
                        return errorResponse(403, "Forbidden");
                    }

                    LOG_INFO("[Chat] Keys synced chat={} updated={} by={}", chatId, updatedCount, currentUserId);

                    if (wsManager && updatedCount > 0) {
                        auto memberIds = chatService.getChatMemberIds(chatId);
                        json syncNotice = {
                            {"type", "chat.keys_synced"},
                            {"payload", {
                                {"chatId", chatId},
                                {"updatedCount", updatedCount}
                            }}
                        };
                        std::string syncPayload = syncNotice.dump();
                        for (const auto& memberId : memberIds) {
                            wsManager->sendToUser(memberId, syncPayload);
                        }
                    }

                    return jsonResponse(200, {
                        {"success", true},
                        {"chatId", chatId},
                        {"updatedCount", updatedCount}
                    });
                } catch (const std::exception& e) {
                    LOG_WARN("[Chat] Sync keys failed chat={} error=\"{}\"", chatId, e.what());
                    return errorResponse(400, "Invalid request format");
                }
            });
    }

} // namespace transport::http
