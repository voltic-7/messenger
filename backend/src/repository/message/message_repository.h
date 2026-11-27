#pragma once

#include <string>
#include <vector>
#include <optional>
#include <memory>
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

    struct SavedMessageInfo {
        std::string id;
        std::string createdAt;
    };

    struct RecipientKeyUpdate {
        std::string messageId;
        std::string userId;
        std::string wrappedKey;
    };

    class MessageRepository {
    public:
        explicit MessageRepository(ConnectionPool& pool);

        // Save new message to database (returns generated message UUID and UTC timestamp)
        std::optional<SavedMessageInfo> saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content);

        // Get message history for chat
        std::vector<MessageModel> getMessagesForChat(const std::string& chatId, int limit = 50, const std::string& beforeTimestamp = "");

        // Mark messages as read (returns pairs of messageId -> senderId for notification routing)
        std::vector<std::pair<std::string, std::string>> markMessagesAsRead(
            const std::string& chatId,
            const std::string& readerUserId,
            const std::string& messageId = ""
        );

        // Batch update recipientKeys for chat messages when members are added
        int batchUpdateRecipientKeys(const std::string& chatId, const std::vector<RecipientKeyUpdate>& updates);

    private:
        std::shared_ptr<ConnectionPool> pool_;
    };

} // namespace database
