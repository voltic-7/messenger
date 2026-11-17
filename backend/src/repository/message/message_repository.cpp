#include "message_repository.h"
#include "logger/logger.h"
#include <pqxx/pqxx>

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
                    "         m.chat_id::text, m.content, m.created_at::text "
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
                    "         m.chat_id::text, m.content, m.created_at::text "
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
                messages.push_back(msg);
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка получения сообщений из БД: {}", e.what());
        }
        return messages;
    }

} // namespace database
