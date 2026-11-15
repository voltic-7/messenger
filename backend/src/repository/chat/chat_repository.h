#pragma once

#include <string>
#include <vector>

namespace database {

    class ChatRepository {
    public:
        explicit ChatRepository(const std::string& connStr);

        // Создать новый чат между пользователями
        int64_t createChat(const std::vector<int64_t>& userIds);

        // Получить список чатов конкретного пользователя
        // (Пока оставляем интерфейс-скелет, который можно будет наполнить логикой)
        bool chatExists(int64_t chatId);

    private:
        std::string connStr_;
    };

} // namespace database