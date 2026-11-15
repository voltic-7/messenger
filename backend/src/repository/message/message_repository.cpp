#include "message_repository.h"
#include "../../../logger/logger.h"
#include <pqxx/pqxx>

namespace database {

    MessageRepository::MessageRepository(const std::string& connStr) : connStr_(connStr) {}

    void MessageRepository::saveMessage(int64_t senderId, int64_t chatId, const std::string& content) {
        try {
            pqxx::connection conn(connStr_);
            pqxx::work txn(conn);

            // SQL-запрос для сохранения сообщения в таблицу
            std::string query = "INSERT INTO messages (sender_id, chat_id, content, created_at) VALUES ($1, $2, $3, NOW());";

            txn.exec_params(query, senderId, chatId, content);
            txn.commit();

            LOG_INFO("[DB] Сообщение от пользователя {} в чат {} успешно сохранено", senderId, chatId);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка сохранения сообщения в БД: {}", e.what());
        }
    }

    std::vector<MessageModel> MessageRepository::getMessagesForChat(int64_t chatId, int limit) {
        std::vector<MessageModel> messages;
        try {
            pqxx::connection conn(connStr_);
            pqxx::work txn(conn);

            std::string query = "SELECT id, sender_id, chat_id, content, created_at FROM messages WHERE chat_id = $1 ORDER BY created_at DESC LIMIT $2;";

            auto result = txn.exec_params(query, chatId, limit);

            for (auto row : result) {
                MessageModel msg;
                msg.id = row["id"].as<int64_t>();
                msg.senderId = row["sender_id"].as<int64_t>();
                msg.chatId = row["chat_id"].as<int64_t>();
                msg.content = row["content"].as<std::string>();
                msg.createdAt = row["created_at"].as<std::string>();
                messages.push_back(msg);
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка получения истории сообщений: {}", e.what());
        }
        return messages;
    }

} // namespace database