#pragma once

#include <string>
#include <vector>
#include <optional>
#include "../../repository/chat/chat_repository.h"
#include "../../repository/message/message_repository.h"

namespace service {

    class ChatService {
    public:
        ChatService(database::ChatRepository& chatRepo, database::MessageRepository& messageRepo);

        // Create new chat between users
        std::string createChat(const std::vector<std::string>& userIds, bool isGroup = false, const std::string& name = "");

        bool isUserInChat(const std::string& chatId, const std::string& userId);

        // Save message
        std::optional<database::SavedMessageInfo> saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content);

        // Get chat message history
        std::vector<database::MessageModel> getChatHistory(const std::string& chatId, int limit = 50, const std::string& beforeTimestamp = "");

        // Mark messages as read
        std::vector<std::pair<std::string, std::string>> markMessagesAsRead(const std::string& chatId, const std::string& readerUserId, const std::string& messageId = "");

        // Get list of user's chats
        std::vector<database::ChatRecord> getUserChats(const std::string& userId);

        // Get single chat metadata and members
        std::optional<database::ChatRecord> getChatById(const std::string& chatId);

        // Get chat member IDs
        std::vector<std::string> getChatMemberIds(const std::string& chatId);

        // Check if chat is a group
        bool isGroupChat(const std::string& chatId);

        // Add members to chat with membership check
        bool addMembers(const std::string& chatId, const std::string& requesterUserId, const std::vector<std::string>& userIds);

        // Get detailed list of chat members
        std::vector<database::ChatMemberInfo> getChatMembers(const std::string& chatId);

        // Synchronize recipientKeys for chat messages when members are added
        int syncMessageKeys(const std::string& chatId, const std::string& requesterUserId, const std::vector<database::RecipientKeyUpdate>& updates);

    private:
        database::ChatRepository& chatRepo_;
        database::MessageRepository& messageRepo_;
    };

} // namespace service
