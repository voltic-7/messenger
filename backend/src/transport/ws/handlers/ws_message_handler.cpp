#include "ws_message_handler.h"
#include <nlohmann/json.hpp>
#include <chrono>
#include <iomanip>
#include <sstream>
#include "logger/logger.h"
#include "security/crypto/crypto_service.h"

using json = nlohmann::json;

namespace transport::ws {

    namespace {
        std::string currentUtcIsoTimestamp() {
            auto now = std::chrono::system_clock::now();
            auto in_time_t = std::chrono::system_clock::to_time_t(now);
            std::stringstream ss;
            ss << std::put_time(std::gmtime(&in_time_t), "%Y-%m-%dT%H:%M:%SZ");
            return ss.str();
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

            // 1. Heartbeat: пинг-понг
            if (type == "ping") {
                json pong;
                pong["type"] = "pong";
                pong["payload"] = json::object();
                conn.send_text(pong.dump());
                return;
            }

            // 2. Авторизация WebSocket соединения по токену
            if (type == "auth") {
                auto payload = j.value("payload", json::object());
                std::string token = payload.value("token", "");
                std::string uid = security::CryptoService::verifyToken(token);
                if (!uid.empty()) {
                    connectionManager_.addConnection(uid, &conn);
                    LOG_INFO("[WebSocket] Клиент успешно авторизован, userId: {}", uid);

                    json ack;
                    ack["type"] = "auth_ack";
                    ack["payload"] = {
                        {"status", "authenticated"},
                        {"userId", uid}
                    };
                    conn.send_text(ack.dump());
                } else {
                    json err;
                    err["type"] = "error";
                    err["payload"] = {{"message", "Invalid auth token"}};
                    conn.send_text(err.dump());
                }
                return;
            }

            // 3. Отметка о прочтении (chat.read или read)
            if (type == "chat.read" || type == "read") {
                if (senderUserId.empty()) {
                    return;
                }

                auto payload = j.contains("payload") ? j["payload"] : j;
                std::string msgId = payload.value("message_id", payload.value("messageId", ""));
                std::string chatId = payload.value("chat_id", payload.value("chatId", ""));

                if (!chatId.empty()) {
                    auto readPairs = messageRepo_.markMessagesAsRead(chatId, senderUserId, msgId);
                    LOG_INFO("[WebSocket] Сообщений прочитано в чате {}: {}", chatId, readPairs.size());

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
                                {"readerId", senderUserId},
                                {"reader_id", senderUserId}
                            };
                            connectionManager_.sendToUser(originalSenderId, readNotice.dump());
                        }
                    }

                    json ack;
                    ack["type"] = "chat.read_ack";
                    ack["payload"] = {
                        {"chatId", chatId},
                        {"chat_id", chatId},
                        {"messageId", msgId},
                        {"message_id", msgId},
                        {"markedCount", readPairs.size()}
                    };
                    conn.send_text(ack.dump());
                }
                return;
            }

            // 4. Обработка сообщения (поддержка "chat.send_message" из ТЗ и "message" из фронтенда)
            if (type == "chat.send_message" || type == "message" || type.empty()) {
                if (senderUserId.empty()) {
                    json err;
                    err["type"] = "error";
                    err["payload"] = {{"message", "Unauthorized: please authenticate with valid token first"}};
                    conn.send_text(err.dump());
                    return;
                }

                json payload = j;
                if (j.contains("payload")) {
                    payload = j["payload"];
                }

                std::string chatId = payload.value("chat_id", payload.value("chatId", ""));
                std::string text = payload.value("content", payload.value("encrypted_payload", ""));
                std::string clientMsgId = payload.value("clientMsgId", "");
                std::string recipientId = payload.value("to_user_id", payload.value("recipientId", ""));

                if (chatId.empty()) {
                    json err;
                    err["type"] = "error";
                    err["payload"] = {{"message", "Missing chat_id parameter"}};
                    conn.send_text(err.dump());
                    return;
                }

                if (chatRepo_ && !chatRepo_->isMember(chatId, senderUserId)) {
                    LOG_WARN("[WebSocket] Отказ в доступе: пользователь {} не является участником чата {}", senderUserId, chatId);
                    json err;
                    err["type"] = "error";
                    err["payload"] = {{"message", "Forbidden: you are not a member of this chat"}};
                    conn.send_text(err.dump());
                    return;
                }

                std::string effectiveSenderId = senderUserId;
                LOG_INFO("[WebSocket] Сообщение от пользователя '{}' в чат '{}'", effectiveSenderId, chatId);

                std::string senderUsername = payload.value("senderUsername", payload.value("sender_username", ""));
                if (senderUsername.empty() && chatRepo_ && !chatId.empty()) {
                    auto members = chatRepo_->getChatMembers(chatId);
                    for (const auto& m : members) {
                        if (m.userId == effectiveSenderId) {
                            senderUsername = m.username;
                            break;
                        }
                    }
                }

                // Сохраняем сообщение в базу данных PostgreSQL
                std::string savedMsgId = messageRepo_.saveMessage(effectiveSenderId, chatId, text);

                // Формируем пакет для получателя(ей)
                std::string createdAt = currentUtcIsoTimestamp();
                json outgoingJson;
                outgoingJson["type"] = (type == "chat.send_message") ? "chat.new_message" : "message";
                outgoingJson["payload"] = {
                    {"id", savedMsgId},
                    {"message_id", savedMsgId},
                    {"chatId", chatId},
                    {"chat_id", chatId},
                    {"senderId", effectiveSenderId},
                    {"from_user_id", effectiveSenderId},
                    {"senderUsername", senderUsername},
                    {"sender_username", senderUsername},
                    {"content", text},
                    {"isRead", false},
                    {"createdAt", createdAt},
                    {"created_at", createdAt}
                };

                // Доставка получателю: либо точечно по recipientId, либо всем участникам чата
                if (!recipientId.empty()) {
                    connectionManager_.sendToUser(recipientId, outgoingJson.dump());
                } else if (chatRepo_ && !chatId.empty()) {
                    auto members = chatRepo_->getChatMemberIds(chatId);
                    for (const auto& memberId : members) {
                        if (memberId != effectiveSenderId) {
                            connectionManager_.sendToUser(memberId, outgoingJson.dump());
                        }
                    }
                }

                // Отправляем квитанцию доставки (ACK) отправителю
                json ack;
                ack["type"] = (type == "chat.send_message") ? "chat.message_ack" : "message_ack";
                ack["payload"] = {
                    {"status", "delivered"},
                    {"chatId", chatId},
                    {"chat_id", chatId},
                    {"messageId", savedMsgId},
                    {"clientMsgId", clientMsgId}
                };
                conn.send_text(ack.dump());
                return;
            }

        } catch (const std::exception& e) {
            LOG_ERROR("[WebSocket] Ошибка обработки сообщения: {}", e.what());

            json err;
            err["type"] = "error";
            err["error"] = "Invalid message format";
            conn.send_text(err.dump());
        }
    }

} // namespace transport::ws
