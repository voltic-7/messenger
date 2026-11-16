#pragma once

#include "crow.h"
#include <unordered_map>
#include <mutex>
#include <string>

namespace transport::ws {

    class WsConnectionManager {
    public:
        // Зарегистрировать пользователя онлайн
        void addConnection(const std::string& userId, crow::websocket::connection* conn);

        // Удалить пользователя при отключении
        void removeConnection(const std::string& userId);

        // Удалить соединение при закрытии сокета
        void removeConnectionByConn(crow::websocket::connection* conn);

        // Получить userId по указателю на соединение
        std::string getUserIdByConn(crow::websocket::connection* conn);

        // Отправить сообщение конкретному пользователю по его ID
        void sendToUser(const std::string& userId, const std::string& message);

    private:
        std::unordered_map<std::string, crow::websocket::connection*> connections_;
        std::unordered_map<crow::websocket::connection*, std::string> connToUser_;
        std::mutex mutex_; // Для потокобезопасности
    };

} // namespace transport::ws
