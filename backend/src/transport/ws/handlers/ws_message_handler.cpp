#include "ws_message_handler.h"
#include <nlohmann/json.hpp>
#include "../../logger/logger.h" // Подключаем твой логгер

using json = nlohmann::json;

namespace transport::ws {

    WsMessageHandler::WsMessageHandler(WsConnectionManager& connectionManager)
        : connectionManager_(connectionManager) {}

    void WsMessageHandler::handleMessage(crow::websocket::connection& conn, const std::string& data, int64_t senderUserId) {
        try {
            // Парсим входящий JSON-документ от клиента
            auto j = json::parse(data);

            int64_t recipientId = j.at("to_user_id").get<int64_t>();
            std::string text = j.at("content").get<std::string>();

            LOG_INFO("[WebSocket] Сообщение от пользователя {} для {}: {}", senderUserId, recipientId, text);

            // Формируем JSON-ответ для получателя
            json outgoingJson;
            outgoingJson["from_user_id"] = senderUserId;
            outgoingJson["content"] = text;

            // Отправляем сообщение адресату через менеджер соединений
            connectionManager_.sendToUser(recipientId, outgoingJson.dump());

            // (Здесь позже можно будет добавить сохранение сообщения в базу данных через message_repository)

        } catch (const std::exception& e) {
            LOG_ERROR("[WebSocket] Ошибка обработки сообщения: {}", e.what());

            json err;
            err["error"] = "Invalid message format";
            conn.send_text(err.dump());
        }
    }

} // namespace transport::ws