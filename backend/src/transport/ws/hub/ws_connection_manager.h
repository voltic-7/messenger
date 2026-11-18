#pragma once

#include "crow.h"
#include <unordered_map>
#include <unordered_set>
#include <mutex>
#include <string>

namespace transport::ws {

    class WsConnectionManager {
    public:
        // Register user connection online (supports multiple connections per user)
        void addConnection(const std::string& userId, crow::websocket::connection* conn);

        // Remove all connections of user on full disconnect
        void removeConnection(const std::string& userId);

        // Remove single connection on socket close
        void removeConnectionByConn(crow::websocket::connection* conn);

        // Get userId by connection pointer
        std::string getUserIdByConn(crow::websocket::connection* conn);

        // Send message to all active connections of a specific user
        void sendToUser(const std::string& userId, const std::string& message);

        // Check if user has at least one active connection
        bool isUserOnline(const std::string& userId);

    private:
        std::unordered_map<std::string, std::unordered_set<crow::websocket::connection*>> userConnections_;
        std::unordered_map<crow::websocket::connection*, std::string> connToUser_;
        std::mutex mutex_; // Thread safety mutex
    };

} // namespace transport::ws
