#include "message_repository.h"
#include "logger/logger.h"
#include <pqxx/pqxx>

namespace database {

    MessageRepository::MessageRepository(const std::string& connStr) : connStr_(connStr) {}

    std::string MessageRepository::saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content) {
        try {
            pqxx::connection conn(connStr_);
            pqxx::work txn(conn);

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

    std::vector<MessageModel> MessageRepository::getMessagesForChat(const std::string& chatId, int limit) {
        std::vector<MessageModel> messages;
        try {
            pqxx::connection conn(connStr_);
            pqxx::work txn(conn);

            std::string query =
                "SELECT m.id::text, m.sender_id::text, COALESCE(u.username, 'Удаленный автор') AS username, "
                "m.chat_id::text, m.content, m.created_at::text "
                "FROM messages m "
                "LEFT JOIN users u ON m.sender_id = u.id "
                "WHERE m.chat_id::text = $1 "
                "ORDER BY m.created_at ASC LIMIT $2;";

            auto result = txn.exec_params(query, chatId, limit);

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
            LOG_ERROR("[DB] Ошибка получения истории сообщений для чата {}: {}", chatId, e.what());
        }
        return messages;
    }

} // namespace database