#include "chat_service.h"

namespace service {

    ChatService::ChatService(database::ChatRepository& chatRepo, database::MessageRepository& messageRepo)
        : chatRepo_(chatRepo), messageRepo_(messageRepo) {}

    std::string ChatService::createChat(const std::vector<std::string>& userIds, bool isGroup, const std::string& name) {
        return chatRepo_.createChat(userIds, isGroup, name);
    }

    bool ChatService::isUserInChat(const std::string& chatId, const std::string& userId) {
        if (chatId.empty() || userId.empty()) return false;
        return chatRepo_.isMember(chatId, userId);
    }

    std::optional<database::SavedMessageInfo> ChatService::saveMessage(const std::string& senderId, const std::string& chatId, const std::string& content) {
        return messageRepo_.saveMessage(senderId, chatId, content);
    }

    std::vector<database::MessageModel> ChatService::getChatHistory(const std::string& chatId, int limit, const std::string& beforeTimestamp) {
        return messageRepo_.getMessagesForChat(chatId, limit, beforeTimestamp);
    }

    std::vector<std::pair<std::string, std::string>> ChatService::markMessagesAsRead(const std::string& chatId, const std::string& readerUserId, const std::string& messageId) {
        return messageRepo_.markMessagesAsRead(chatId, readerUserId, messageId);
    }

    std::vector<database::ChatRecord> ChatService::getUserChats(const std::string& userId) {
        return chatRepo_.getUserChats(userId);
    }

    std::optional<database::ChatRecord> ChatService::getChatById(const std::string& chatId) {
        return chatRepo_.getChatById(chatId);
    }

    std::vector<std::string> ChatService::getChatMemberIds(const std::string& chatId) {
        return chatRepo_.getChatMemberIds(chatId);
    }

    bool ChatService::isGroupChat(const std::string& chatId) {
        return chatRepo_.isGroup(chatId);
    }

    bool ChatService::addMembers(const std::string& chatId, const std::string& requesterUserId, const std::vector<std::string>& userIds) {
        if (!isUserInChat(chatId, requesterUserId)) {
            return false;
        }
        if (!isGroupChat(chatId)) {
            return false;
        }
        chatRepo_.addMembers(chatId, userIds);
        return true;
    }

    std::vector<database::ChatMemberInfo> ChatService::getChatMembers(const std::string& chatId) {
        return chatRepo_.getChatMembers(chatId);
    }

    int ChatService::syncMessageKeys(const std::string& chatId, const std::string& requesterUserId, const std::vector<database::RecipientKeyUpdate>& updates) {
        if (!isUserInChat(chatId, requesterUserId)) {
            return -1;
        }
        return messageRepo_.batchUpdateRecipientKeys(chatId, updates);
    }

} // namespace service
