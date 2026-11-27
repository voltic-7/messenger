#include "ws_message_handler.h"
#include <nlohmann/json.hpp>
#include "logger/logger.h"
#include "security/crypto/crypto_service.h"

using json = nlohmann::json;

namespace transport::ws {

    namespace {
        void sendWsError(crow::websocket::connection& conn, const std::string& message) {
            json err = {
                {"type", "error"},
                {"payload", {{"message", message}}}
            };
            conn.send_text(err.dump());
        }
    }

    WsMessageHandler::WsMessageHandler(WsConnectionManager& connectionManager,
                                       database::MessageRepository& messageRepo,
                                       database::ChatRepository* chatRepo)
        : connectionManager_(connectionManager), messageRepo_(messageRepo), chatRepo_(chatRepo) {}

    void WsMessageHandler::handleMessage(crow::websocket::connection& conn, const std::string& data, const std::string& senderUserId) {
        try {
            auto j = json::parse(data);
            std::string type = j.value("type", "");

            if (type == "ping") {
                json pong = {
                    {"type", "pong"},
                    {"payload", json::object()}
                };
                conn.send_text(pong.dump());
                return;
            }

            if (type == "auth") {
                auto payload = j.value("payload", json::object());
                std::string token = payload.value("token", "");
                std::string uid = security::CryptoService::verifyToken(token);
                if (!uid.empty()) {
                    connectionManager_.addConnection(uid, &conn);
                    LOG_INFO("[WebSocket] Client authenticated, userId: {}", uid);

                    json ack = {
                        {"type", "auth_ack"},
                        {"payload", {
                            {"status", "authenticated"},
                            {"userId", uid}
                        }}
                    };
                    conn.send_text(ack.dump());
                } else {
                    sendWsError(conn, "Invalid auth token");
                }
                return;
            }

            if (type == "chat.read" || type == "read") {
                if (senderUserId.empty()) {
                    sendWsError(conn, "Unauthorized: please authenticate first");
                    return;
                }

                auto payload = j.contains("payload") ? j["payload"] : j;
                std::string msgId = payload.value("messageId", payload.value("message_id", ""));
                std::string chatId = payload.value("chatId", payload.value("chat_id", ""));
                if (chatId.empty()) {
                    return;
                }

                if (chatRepo_ && !chatRepo_->isMember(chatId, senderUserId)) {
                    sendWsError(conn, "Forbidden: you are not a member of this chat");
                    return;
                }

                auto readPairs = messageRepo_.markMessagesAsRead(chatId, senderUserId, msgId);
                LOG_INFO("[WebSocket] Messages marked as read in chat {}: count={}", chatId, readPairs.size());

                for (const auto& [readMsgId, originalSenderId] : readPairs) {
                    if (!originalSenderId.empty()) {
                        json readNotice = {
                            {"type", "chat.message_read"},
                            {"payload", {
                                {"chatId", chatId},
                                {"messageId", readMsgId},
                                {"readerId", senderUserId}
                            }}
                        };
                        connectionManager_.sendToUser(originalSenderId, readNotice.dump());
                    }
                }

                json ack = {
                    {"type", "chat.read_ack"},
                    {"payload", {
                        {"chatId", chatId},
                        {"messageId", msgId},
                        {"markedCount", readPairs.size()}
                    }}
                };
                conn.send_text(ack.dump());
                return;
            }

            if (type == "chat.send_message" || type == "message") {
                if (senderUserId.empty()) {
                    sendWsError(conn, "Unauthorized: please authenticate with valid token first");
                    return;
                }

                json payload = j.contains("payload") ? j["payload"] : j;
                std::string chatId = payload.value("chatId", payload.value("chat_id", ""));
                std::string text = payload.value("content", payload.value("encrypted_payload", ""));
                std::string clientMsgId = payload.value("clientMsgId", "");
                std::string recipientId = payload.value("to_user_id", payload.value("recipientId", ""));

                if (chatId.empty()) {
                    sendWsError(conn, "Missing chatId parameter");
                    return;
                }
                if (text.empty()) {
                    sendWsError(conn, "Message content cannot be empty");
                    return;
                }

                bool isGroupChat = false;
                std::string senderUsername = payload.value("senderUsername", payload.value("sender_username", ""));
                std::vector<std::string> recipientIds;

                if (chatRepo_) {
                    auto chatOpt = chatRepo_->getChatById(chatId);
                    bool isMember = false;
                    if (chatOpt.has_value()) {
                        isGroupChat = chatOpt->isGroup;
                        recipientIds.reserve(chatOpt->members.size());
                        for (const auto& m : chatOpt->members) {
                            if (m.userId == senderUserId) {
                                isMember = true;
                                if (senderUsername.empty()) {
                                    senderUsername = m.username;
                                }
                            } else {
                                recipientIds.push_back(m.userId);
                            }
                        }
                    }

                    if (!isMember) {
                        LOG_WARN("[WebSocket] Access denied: user {} is not a member of chat {}", senderUserId, chatId);
                        sendWsError(conn, "Forbidden: you are not a member of this chat");
                        return;
                    }
                } else if (!recipientId.empty()) {
                    recipientIds.push_back(recipientId);
                }

                LOG_INFO("[WebSocket] Message from user '{}' to chat '{}'", senderUserId, chatId);

                auto savedOpt = messageRepo_.saveMessage(senderUserId, chatId, text);
                if (!savedOpt.has_value()) {
                    sendWsError(conn, "Failed to save message");
                    return;
                }

                json outgoingJson = {
                    {"type", (type == "chat.send_message") ? "chat.new_message" : "message"},
                    {"payload", {
                        {"id", savedOpt->id},
                        {"chatId", chatId},
                        {"isGroup", isGroupChat},
                        {"senderId", senderUserId},
                        {"senderUsername", senderUsername},
                        {"content", text},
                        {"isRead", false},
                        {"createdAt", savedOpt->createdAt}
                    }}
                };
                std::string outgoingStr = outgoingJson.dump();
                for (const auto& targetId : recipientIds) {
                    connectionManager_.sendToUser(targetId, outgoingStr);
                }

                json ack = {
                    {"type", (type == "chat.send_message") ? "chat.message_ack" : "message_ack"},
                    {"payload", {
                        {"status", "delivered"},
                        {"chatId", chatId},
                        {"messageId", savedOpt->id},
                        {"clientMsgId", clientMsgId}
                    }}
                };
                conn.send_text(ack.dump());
                return;
            }

            sendWsError(conn, "Unsupported packet type");

        } catch (const std::exception& e) {
            LOG_ERROR("[WebSocket] Error processing message: {}", e.what());
            sendWsError(conn, "Invalid message format");
        }
    }

} // namespace transport::ws
