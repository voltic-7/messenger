#pragma once

#include <string>
#include <pqxx/pqxx>

namespace database {

    class MessageRepository {
    public:
        explicit MessageRepository(const std::string& connStr);

        // Сохранить новое сообщение в базу данных
        void saveMessage(int64_t senderId, int64_t recipientId, const std::string& content);

    private:
        std::string connStr_;
    };

} // namespace database