#pragma once

#include "crow.h"
#include <unordered_map>
#include <mutex>
#include <string>

namespace transport::ws {

    class WsConnectionManager {
    public:
        // Зарегистрировать пользователя онлайн
        void addConnection(int64_t userId, crow::websocket::connection* conn);

        // Удалить пользователя при отключении
        void removeConnection(int64_t userId);

        // Отправить сообщение конкретному пользователю по его ID
        void sendToUser(int64_t userId, const std::string& message);

    private:
        std::unordered_map<int64_t, crow::websocket::connection*> connections_;
        std::mutex mutex_; // Для потокобезопасности (ведь у нас multithreaded сервер!)
    };

} // namespace transport::ws