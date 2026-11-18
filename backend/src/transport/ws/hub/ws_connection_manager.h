#pragma once

#include "crow.h"
#include <unordered_map>
#include <mutex>
#include <string>

namespace transport::ws {

    class WsConnectionManager {
    public:
        // Register user connection online
        void addConnection(const std::string& userId, crow::websocket::connection* conn);

        // Remove user on disconnect
        void removeConnection(const std::string& userId);

        // Remove connection on socket close
        void removeConnectionByConn(crow::websocket::connection* conn);

        // Get userId by connection pointer
        std::string getUserIdByConn(crow::websocket::connection* conn);

        // Send message to a specific user by ID
        void sendToUser(const std::string& userId, const std::string& message);

    private:
        std::unordered_map<std::string, crow::websocket::connection*> connections_;
        std::unordered_map<crow::websocket::connection*, std::string> connToUser_;
        std::mutex mutex_; // Thread safety mutex
    };

} // namespace transport::ws
