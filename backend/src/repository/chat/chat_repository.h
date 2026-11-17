#pragma once

#include <string>
#include <vector>
#include <memory>
#include "../connection_pool.h"

namespace database {

    struct ChatMemberInfo {
        std::string userId;
        std::string username;
        std::string publicKey;
    };

    struct ChatRecord {
        std::string id;
        bool isGroup{false};
        std::string name;
        std::string createdAt;
        std::vector<ChatMemberInfo> members;
        std::string lastMessageId;
        std::string lastMessageSenderId;
        std::string lastMessageSenderUsername;
        std::string lastMessageContent;
        std::string lastMessageCreatedAt;
        bool lastMessageIsRead{false};
    };

    class ChatRepository {
    public:
        explicit ChatRepository(ConnectionPool& pool);
        explicit ChatRepository(const std::string& connStr);

        // Создать новый чат между пользователями (сохраняет в chats и chat_members)
        std::string createChat(const std::vector<std::string>& userIds, bool isGroup = false, const std::string& name = "");

        // Добавить участника в чат
        void addMember(const std::string& chatId, const std::string& userId);

        // Добавить нескольких участников в чат
        void addMembers(const std::string& chatId, const std::vector<std::string>& userIds);

        // Получить список чатов пользователя
        std::vector<ChatRecord> getUserChats(const std::string& userId);

        // Проверить, является ли пользователь участником чата
        bool isMember(const std::string& chatId, const std::string& userId);

        // Проверить, является ли чат групповым
        bool isGroup(const std::string& chatId);

        // Проверка существования чата
        bool chatExists(const std::string& chatId);

        // Получить список ID участников чата
        std::vector<std::string> getChatMemberIds(const std::string& chatId);

        // Получить подробный список участников чата
        std::vector<ChatMemberInfo> getChatMembers(const std::string& chatId);

    private:
        std::shared_ptr<ConnectionPool> pool_;
    };

} // namespace database
