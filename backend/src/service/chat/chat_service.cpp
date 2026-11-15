#include "chat_service.h"

namespace service {

    ChatService::ChatService(database::ChatRepository& chatRepo, database::MessageRepository& messageRepo)
        : chatRepo_(chatRepo), messageRepo_(messageRepo) {}

    int64_t ChatService::createChat(const std::vector<int64_t>& userIds) {
        return chatRepo_.createChat(userIds);
    }

    void ChatService::saveMessage(int64_t senderId, int64_t chatId, const std::string& content) {
        messageRepo_.saveMessage(senderId, chatId, content);
    }

    std::vector<database::MessageModel> ChatService::getChatHistory(int64_t chatId, int limit) {
        return messageRepo_.getMessagesForChat(chatId, limit);
    }

} // namespace service