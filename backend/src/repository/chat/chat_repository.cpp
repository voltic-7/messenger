#include "chat_repository.h"

namespace database {

    ChatRepository::ChatRepository(const std::string& connStr) : connStr_(connStr) {}

    int64_t ChatRepository::createChat(const std::vector<int64_t>& /*userIds*/) {
        // Здесь в будущем будет логика INSERT в таблицы chats и chat_participants
        return 0;
    }

    bool ChatRepository::chatExists(int64_t /*chatId*/) {
        // Проверка существования чата
        return true;
    }

} // namespace database