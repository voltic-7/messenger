#include "ws_message_handler.h"
#include <nlohmann/json.hpp>
#include "../../logger/logger.h"

using json = nlohmann::json;

namespace transport::ws {

    WsMessageHandler::WsMessageHandler(WsConnectionManager& connectionManager, database::MessageRepository& messageRepo)
        : connectionManager_(connectionManager), messageRepo_(messageRepo) {}

    void WsMessageHandler::handleMessage(crow::websocket::connection& conn, const std::string& data, int64_t senderUserId) {
        try {
            // Парсим входящий JSON-документ от клиента
            auto j = json::parse(data);

            int64_t chatId = j.at("chat_id").get<int64_t>();
            int64_t recipientId = j.at("to_user_id").get<int64_t>();
            std::string text = j.at("content").get<std::string>();

            LOG_INFO("[WebSocket] Сообщение от пользователя {} в чат {}: {}", senderUserId, chatId, text);

            // 1. СОХРАНЯЕМ В БАЗУ ДАННЫХ
            messageRepo_.saveMessage(senderUserId, chatId, text);

            // 2. Формируем JSON-ответ для получателя в реальном времени
            json outgoingJson;
            outgoingJson["chat_id"] = chatId;
            outgoingJson["from_user_id"] = senderUserId;
            outgoingJson["content"] = text;

            // Отправляем адресату через менеджер соединений
            connectionManager_.sendToUser(recipientId, outgoingJson.dump());

        } catch (const std::exception& e) {
            LOG_ERROR("[WebSocket] Ошибка обработки сообщения: {}", e.what());

            json err;
            err["error"] = "Invalid message format";
            conn.send_text(err.dump());
        }
    }

} // namespace transport::ws