#include "message_repository.h"
#include "logger/logger.h"
#include <pqxx/pqxx>
#include <nlohmann/json.hpp>

namespace database {

    MessageRepository::MessageRepository(ConnectionPool& pool)
        : pool_(std::shared_ptr<ConnectionPool>(&pool, [](ConnectionPool*){})) {}

    MessageRepository::MessageRepository(const std::string& connStr)
        : pool_(std::make_shared<ConnectionPool>(connStr, 5)) {}

    std::string MessageRepository::saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content) {
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            pqxx::result res;
            if (senderId.empty()) {
                res = txn.exec_params(
                    "INSERT INTO messages (chat_id, content, created_at) VALUES ($1::uuid, $2, NOW()) RETURNING id::text;",
                    chatId, content
                );
            } else {
                res = txn.exec_params(
                    "INSERT INTO messages (sender_id, chat_id, content, created_at) VALUES ($1::uuid, $2::uuid, $3, NOW()) RETURNING id::text;",
                    senderId, chatId, content
                );
            }

            txn.commit();
            std::string msgId = res.empty() ? "" : res[0]["id"].as<std::string>();
            LOG_INFO("[DB] Сообщение {} от пользователя {} в чат {} успешно сохранено", msgId, senderId, chatId);
            return msgId;
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка сохранения сообщения в БД: {}", e.what());
            return "";
        }
    }

    std::vector<MessageModel> MessageRepository::getMessagesForChat(const std::string& chatId, int limit, const std::string& beforeTimestamp) {
        std::vector<MessageModel> messages;
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            pqxx::result result;
            if (beforeTimestamp.empty()) {
                std::string query =
                    "SELECT * FROM ("
                    "  SELECT m.id::text, m.sender_id::text, COALESCE(u.username, 'Удаленный автор') AS username, "
                    "         m.chat_id::text, m.content, m.created_at::text, COALESCE(m.is_read, FALSE) AS is_read "
                    "  FROM messages m "
                    "  LEFT JOIN users u ON m.sender_id = u.id "
                    "  WHERE m.chat_id::text = $1 "
                    "  ORDER BY m.created_at DESC "
                    "  LIMIT $2"
                    ") sub "
                    "ORDER BY sub.created_at ASC;";
                result = txn.exec_params(query, chatId, limit);
            } else {
                std::string query =
                    "SELECT * FROM ("
                    "  SELECT m.id::text, m.sender_id::text, COALESCE(u.username, 'Удаленный автор') AS username, "
                    "         m.chat_id::text, m.content, m.created_at::text, COALESCE(m.is_read, FALSE) AS is_read "
                    "  FROM messages m "
                    "  LEFT JOIN users u ON m.sender_id = u.id "
                    "  WHERE m.chat_id::text = $1 AND m.created_at < $3::timestamptz "
                    "  ORDER BY m.created_at DESC "
                    "  LIMIT $2"
                    ") sub "
                    "ORDER BY sub.created_at ASC;";
                result = txn.exec_params(query, chatId, limit, beforeTimestamp);
            }

            for (auto row : result) {
                MessageModel msg;
                msg.id = row["id"].as<std::string>();
                msg.senderId = row["sender_id"].is_null() ? "" : row["sender_id"].as<std::string>();
                msg.senderUsername = row["username"].as<std::string>();
                msg.chatId = row["chat_id"].as<std::string>();
                msg.content = row["content"].is_null() ? "" : row["content"].as<std::string>();
                msg.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();
                msg.isRead = row["is_read"].is_null() ? false : row["is_read"].as<bool>();
                messages.push_back(msg);
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка получения сообщений из БД: {}", e.what());
        }
        return messages;
    }

    std::vector<std::pair<std::string, std::string>> MessageRepository::markMessagesAsRead(
        const std::string& chatId,
        const std::string& readerUserId,
        const std::string& messageId) {
        std::vector<std::pair<std::string, std::string>> updated;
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
            for (auto row : res) {
                std::string mId = row["id"].as<std::string>();
                std::string sId = row["sender_id"].as<std::string>();
                updated.emplace_back(mId, sId);
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка обновления статуса прочтения сообщений: {}", e.what());
        }
        return updated;
    }

    int MessageRepository::batchUpdateRecipientKeys(const std::string& chatId, const std::vector<RecipientKeyUpdate>& updates) {
        if (updates.empty()) {
            return 0;
        }

        std::unordered_map<std::string, std::vector<std::pair<std::string, std::string>>> updatesByMessage;
        for (const auto& item : updates) {
            if (!item.messageId.empty() && !item.userId.empty() && !item.wrappedKey.empty()) {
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

            for (const auto& [messageId, userKeys] : updatesByMessage) {
                auto res = txn.exec_params(
                    "SELECT content FROM messages WHERE id::text = $1 AND chat_id::text = $2 FOR UPDATE;",
                    messageId, chatId
                );

                if (res.empty()) {
                    continue;
                }

                std::string rawContent = res[0]["content"].is_null() ? "" : res[0]["content"].as<std::string>();
                if (rawContent.empty() || rawContent.front() != '{') {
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

                    for (const auto& [userId, wrappedKey] : userKeys) {
                        j["recipientKeys"][userId] = wrappedKey;
                    }

                    std::string newContent = j.dump();

                    txn.exec_params(
                        "UPDATE messages SET content = $1 WHERE id::text = $2 AND chat_id::text = $3;",
                        newContent, messageId, chatId
                    );
                    updatedCount += static_cast<int>(userKeys.size());
                } catch (const std::exception& jsonEx) {
                    LOG_WARN("[DB] Не удалось распарсить JSON сообщения {}: {}", messageId, jsonEx.what());
                }
            }

            txn.commit();
            LOG_INFO("[DB] batchUpdateRecipientKeys: успешно обновлено {} из {} записей для чата {}", updatedCount, updates.size(), chatId);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка пакетного обновления recipientKeys в чате {}: {}", chatId, e.what());
        }
        return updatedCount;
    }

} // namespace database
