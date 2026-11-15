#pragma once

#include <string>
#include <vector>
#include "../../repository/chat/chat_repository.h"
#include "../../repository/message/message_repository.h"

namespace service {

    class ChatService {
    public:
        ChatService(database::ChatRepository& chatRepo, database::MessageRepository& messageRepo);

        // Создание нового чата между пользователями
        int64_t createChat(const std::vector<int64_t>& userIds);

        // Сохранение сообщения
        void saveMessage(int64_t senderId, int64_t chatId, const std::string& content);

        // Получение истории сообщений чата
        std::vector<database::MessageModel> getChatHistory(int64_t chatId, int limit = 50);

    private:
        database::ChatRepository& chatRepo_;
        database::MessageRepository& messageRepo_;
    };

} // namespace service