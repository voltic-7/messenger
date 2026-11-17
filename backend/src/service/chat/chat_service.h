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
        std::string createChat(const std::vector<std::string>& userIds, bool isGroup = false, const std::string& name = "");

        bool isUserInChat(const std::string& chatId, const std::string& userId);

        // Сохранение сообщения
        std::string saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content);

        // Получение истории сообщений чата
        std::vector<database::MessageModel> getChatHistory(const std::string& chatId, int limit = 50, const std::string& beforeTimestamp = "");

        // Пометка сообщений прочитанными
        std::vector<std::pair<std::string, std::string>> markMessagesAsRead(const std::string& chatId, const std::string& readerUserId, const std::string& messageId = "");

        // Получение списка чатов пользователя
        std::vector<database::ChatRecord> getUserChats(const std::string& userId);

        // Получение ID участников чата
        std::vector<std::string> getChatMemberIds(const std::string& chatId);

        // Проверка, является ли чат групповым
        bool isGroupChat(const std::string& chatId);

        // Добавление участников в чат с проверкой прав запрашивающего
        bool addMembers(const std::string& chatId, const std::string& requesterUserId, const std::vector<std::string>& userIds);

        // Получение подробного списка участников чата
        std::vector<database::ChatMemberInfo> getChatMembers(const std::string& chatId);

        // Синхронизация recipientKeys для сообщений чата при добавлении участников
        int syncMessageKeys(const std::string& chatId, const std::string& requesterUserId, const std::vector<database::RecipientKeyUpdate>& updates);

    private:
        database::ChatRepository& chatRepo_;
        database::MessageRepository& messageRepo_;
    };

} // namespace service
