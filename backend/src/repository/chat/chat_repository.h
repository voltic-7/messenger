#pragma once

#include <string>
#include <vector>
#include <optional>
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
        int unreadCount{0};
    };

    class ChatRepository {
    public:
        explicit ChatRepository(ConnectionPool& pool);

        // Create new chat between users (inserts into chats and chat_members)
        std::string createChat(const std::vector<std::string>& userIds, bool isGroup = false, const std::string& name = "");

        // Add member to chat
        void addMember(const std::string& chatId, const std::string& userId);

        // Add multiple members to chat
        void addMembers(const std::string& chatId, const std::vector<std::string>& userIds);

        // Get list of user's chats
        std::vector<ChatRecord> getUserChats(const std::string& userId);

        // Get single chat metadata and members by ID
        std::optional<ChatRecord> getChatById(const std::string& chatId);

        // Check if user is a member of chat
        bool isMember(const std::string& chatId, const std::string& userId);

        // Check if chat is a group
        bool isGroup(const std::string& chatId);

        // Check if chat exists
        bool chatExists(const std::string& chatId);

        // Get list of chat member IDs
        std::vector<std::string> getChatMemberIds(const std::string& chatId);

        // Get detailed list of chat members
        std::vector<ChatMemberInfo> getChatMembers(const std::string& chatId);

    private:
        std::shared_ptr<ConnectionPool> pool_;
    };

} // namespace database
