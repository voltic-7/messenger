#pragma once

#include <string>
#include <vector>
#include <optional>
#include <memory>
#include <pqxx/pqxx>
#include "../connection_pool.h"

namespace database {

    struct MessageModel {
        std::string id;
        std::string senderId;
        std::string senderUsername;
        std::string chatId;
        std::string content;
        std::string createdAt;
        bool isRead{false};
    };

    struct RecipientKeyUpdate {
        std::string messageId;
        std::string userId;
        std::string wrappedKey;
    };

    class MessageRepository {
    public:
        explicit MessageRepository(ConnectionPool& pool);
        explicit MessageRepository(const std::string& connStr);

        // Сохранить новое сообщение в базу данных (возвращает сгенерированный UUID сообщения)
        std::string saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content);

        // Получить историю сообщений для чата
        std::vector<MessageModel> getMessagesForChat(const std::string& chatId, int limit = 50, const std::string& beforeTimestamp = "");

        // Отметить сообщения прочитанными (возвращает пары messageId -> senderId для уведомлений)
        std::vector<std::pair<std::string, std::string>> markMessagesAsRead(
            const std::string& chatId,
            const std::string& readerUserId,
            const std::string& messageId = ""
        );

        // Пакетное обновление recipientKeys для сообщений чата при добавлении участников
        int batchUpdateRecipientKeys(const std::string& chatId, const std::vector<RecipientKeyUpdate>& updates);

    private:
        std::shared_ptr<ConnectionPool> pool_;
    };

} // namespace database
