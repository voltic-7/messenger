#include "message_repository.h"
#include "../uuid_utils.h"
#include "logger/logger.h"
#include <pqxx/pqxx>
#include <nlohmann/json.hpp>
#include <unordered_map>

namespace database {

    MessageRepository::MessageRepository(ConnectionPool& pool)
        : pool_(std::shared_ptr<ConnectionPool>(&pool, [](ConnectionPool*){})) {}

    std::optional<SavedMessageInfo> MessageRepository::saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content) {
        if (!isValidUuid(chatId) || (!senderId.empty() && !isValidUuid(senderId))) {
            return std::nullopt;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            pqxx::result res;
            if (senderId.empty()) {
                res = txn.exec_params(
                    "INSERT INTO messages (chat_id, content, created_at) "
                    "VALUES ($1::uuid, $2, NOW()) "
                    "RETURNING id::text, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at;",
                    chatId, content
                );
            } else {
                res = txn.exec_params(
                    "INSERT INTO messages (sender_id, chat_id, content, created_at) "
                    "VALUES ($1::uuid, $2::uuid, $3, NOW()) "
                    "RETURNING id::text, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at;",
                    senderId, chatId, content
                );
            }

            txn.commit();
            if (res.empty()) {
                return std::nullopt;
            }
            SavedMessageInfo info;
            info.id = res[0]["id"].as<std::string>();
            info.createdAt = res[0]["created_at"].as<std::string>();
            LOG_INFO("[DB] Message {} from user {} saved to chat {} successfully", info.id, senderId, chatId);
            return info;
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to save message to DB: {}", e.what());
            return std::nullopt;
        }
    }

    std::vector<MessageModel> MessageRepository::getMessagesForChat(const std::string& chatId, int limit, const std::string& beforeTimestamp) {
        std::vector<MessageModel> messages;
        if (!isValidUuid(chatId)) {
            return messages;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            pqxx::result result;
            if (beforeTimestamp.empty()) {
                std::string query =
                    "SELECT * FROM ("
                    "  SELECT m.id::text, m.sender_id::text, COALESCE(u.username, 'Deleted user') AS username, "
                    "         m.chat_id::text, m.content, m.created_at AS raw_created_at, "
                    "         to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at, "
                    "         COALESCE(m.is_read, FALSE) AS is_read "
                    "  FROM messages m "
                    "  LEFT JOIN users u ON m.sender_id = u.id "
                    "  WHERE m.chat_id = $1::uuid "
                    "  ORDER BY m.created_at DESC, m.id DESC "
                    "  LIMIT $2"
                    ") sub "
                    "ORDER BY sub.raw_created_at ASC, sub.id ASC;";
                result = txn.exec_params(query, chatId, limit);
            } else {
                std::string query =
                    "SELECT * FROM ("
                    "  SELECT m.id::text, m.sender_id::text, COALESCE(u.username, 'Deleted user') AS username, "
                    "         m.chat_id::text, m.content, m.created_at AS raw_created_at, "
                    "         to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at, "
                    "         COALESCE(m.is_read, FALSE) AS is_read "
                    "  FROM messages m "
                    "  LEFT JOIN users u ON m.sender_id = u.id "
                    "  WHERE m.chat_id = $1::uuid AND m.created_at < $3::timestamptz "
                    "  ORDER BY m.created_at DESC, m.id DESC "
                    "  LIMIT $2"
                    ") sub "
                    "ORDER BY sub.raw_created_at ASC, sub.id ASC;";
                result = txn.exec_params(query, chatId, limit, beforeTimestamp);
            }

            messages.reserve(result.size());
            for (const auto& row : result) {
                MessageModel msg;
                msg.id = row["id"].as<std::string>();
                msg.senderId = row["sender_id"].is_null() ? "" : row["sender_id"].as<std::string>();
                msg.senderUsername = row["username"].as<std::string>();
                msg.chatId = row["chat_id"].as<std::string>();
                msg.content = row["content"].is_null() ? "" : row["content"].as<std::string>();
                msg.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();
                msg.isRead = row["is_read"].is_null() ? false : row["is_read"].as<bool>();
                messages.push_back(std::move(msg));
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to fetch messages from DB: {}", e.what());
        }
        return messages;
    }

    std::vector<std::pair<std::string, std::string>> MessageRepository::markMessagesAsRead(
        const std::string& chatId,
        const std::string& readerUserId,
        const std::string& messageId) {
        std::vector<std::pair<std::string, std::string>> updated;
        if (!isValidUuid(chatId) || (!readerUserId.empty() && !isValidUuid(readerUserId)) || (!messageId.empty() && !isValidUuid(messageId))) {
            return updated;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            pqxx::result res;
            if (!messageId.empty()) {
                if (readerUserId.empty()) {
                    res = txn.exec_params(
                        "UPDATE messages SET is_read = TRUE "
                        "WHERE chat_id = $1::uuid AND id = $2::uuid AND is_read = FALSE "
                        "RETURNING id::text, COALESCE(sender_id::text, '') AS sender_id;",
                        chatId, messageId
                    );
                } else {
                    res = txn.exec_params(
                        "UPDATE messages SET is_read = TRUE "
                        "WHERE chat_id = $1::uuid AND id = $2::uuid AND is_read = FALSE "
                        "  AND (sender_id != $3::uuid OR sender_id IS NULL) "
                        "RETURNING id::text, COALESCE(sender_id::text, '') AS sender_id;",
                        chatId, messageId, readerUserId
                    );
                }
            } else {
                if (readerUserId.empty()) {
                    res = txn.exec_params(
                        "UPDATE messages SET is_read = TRUE "
                        "WHERE chat_id = $1::uuid AND is_read = FALSE "
                        "RETURNING id::text, COALESCE(sender_id::text, '') AS sender_id;",
                        chatId
                    );
                } else {
                    res = txn.exec_params(
                        "UPDATE messages SET is_read = TRUE "
                        "WHERE chat_id = $1::uuid AND is_read = FALSE "
                        "  AND (sender_id != $2::uuid OR sender_id IS NULL) "
                        "RETURNING id::text, COALESCE(sender_id::text, '') AS sender_id;",
                        chatId, readerUserId
                    );
                }
            }

            txn.commit();
            updated.reserve(res.size());
            for (const auto& row : res) {
                updated.emplace_back(row["id"].as<std::string>(), row["sender_id"].as<std::string>());
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to update message read status: {}", e.what());
        }
        return updated;
    }

    int MessageRepository::batchUpdateRecipientKeys(const std::string& chatId, const std::vector<RecipientKeyUpdate>& updates) {
        if (updates.empty() || !isValidUuid(chatId)) {
            return 0;
        }

        std::unordered_map<std::string, std::vector<std::pair<std::string, std::string>>> updatesByMessage;
        for (const auto& item : updates) {
            if (isValidUuid(item.messageId) && isValidUuid(item.userId) && !item.wrappedKey.empty()) {
                updatesByMessage[item.messageId].emplace_back(item.userId, item.wrappedKey);
            }
        }

        if (updatesByMessage.empty()) {
            return 0;
        }

        int updatedCount = 0;
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            nlohmann::json msgIdsJson = nlohmann::json::array();
            for (const auto& [msgId, _] : updatesByMessage) {
                msgIdsJson.push_back(msgId);
            }

            auto rows = txn.exec_params(
                "SELECT id::text, content FROM messages "
                "WHERE chat_id = $1::uuid "
                "  AND id IN (SELECT value::uuid FROM json_array_elements_text($2::json) AS value) "
                "FOR UPDATE;",
                chatId, msgIdsJson.dump()
            );

            nlohmann::json updatedRecords = nlohmann::json::array();
            for (const auto& row : rows) {
                std::string messageId = row["id"].as<std::string>();
                std::string rawContent = row["content"].is_null() ? "" : row["content"].as<std::string>();
                if (rawContent.empty() || rawContent.front() != '{') {
                    continue;
                }

                auto it = updatesByMessage.find(messageId);
                if (it == updatesByMessage.end()) {
                    continue;
                }

                try {
                    auto j = nlohmann::json::parse(rawContent);
                    if (!j.is_object()) {
                        continue;
                    }

                    if (!j.contains("recipientKeys") || !j["recipientKeys"].is_object()) {
                        j["recipientKeys"] = nlohmann::json::object();
                    }

                    for (const auto& [userId, wrappedKey] : it->second) {
                        j["recipientKeys"][userId] = wrappedKey;
                    }

                    updatedRecords.push_back({
                        {"id", messageId},
                        {"new_content", j.dump()}
                    });
                    updatedCount += static_cast<int>(it->second.size());
                } catch (const std::exception& jsonEx) {
                    LOG_WARN("[DB] Failed to parse message JSON {}: {}", messageId, jsonEx.what());
                }
            }

            if (!updatedRecords.empty()) {
                txn.exec_params(
                    "UPDATE messages AS m "
                    "SET content = v.new_content "
                    "FROM json_to_recordset($2::json) AS v(id uuid, new_content text) "
                    "WHERE m.id = v.id AND m.chat_id = $1::uuid;",
                    chatId, updatedRecords.dump()
                );
            }

            txn.commit();
            LOG_INFO("[DB] batchUpdateRecipientKeys: successfully updated {} of {} entries for chat {}", updatedCount, updates.size(), chatId);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to batch update recipientKeys in chat {}: {}", chatId, e.what());
        }
        return updatedCount;
    }

} // namespace database
