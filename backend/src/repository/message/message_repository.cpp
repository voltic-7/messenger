#include "message_repository.h"
#include "../../../logger/logger.h"

namespace database {

    MessageRepository::MessageRepository(const std::string& connStr) : connStr_(connStr) {}

    void MessageRepository::saveMessage(int64_t senderId, int64_t recipientId, const std::string& content) {
        try {
            pqxx::connection conn(connStr_);
            pqxx::work txn(conn);

            // SQL-запрос для вставки сообщения в таблицу (предполагаем, что таблица называется messages)
            std::string query = "INSERT INTO messages (sender_id, recipient_id, content, created_at) VALUES ($1, $2, $3, NOW());";

            txn.exec_params(query, senderId, recipientId, content);
            txn.commit();

            LOG_INFO("[DB] Сообщение от {} для {} успешно сохранено в базу данных", senderId, recipientId);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка сохранения сообщения в БД: {}", e.what());
        }
    }

} // namespace database