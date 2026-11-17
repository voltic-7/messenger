#include "ws_connection_manager.h"

namespace transport::ws {

    void WsConnectionManager::addConnection(const std::string& userId, crow::websocket::connection* conn) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (conn != nullptr) {
            auto it = connToUser_.find(conn);
            if (it != connToUser_.end() && it->second != userId) {
                connections_.erase(it->second);
            }
            connToUser_[conn] = userId;
        }
        connections_[userId] = conn;
    }

    void WsConnectionManager::removeConnection(const std::string& userId) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = connections_.find(userId);
        if (it != connections_.end()) {
            if (it->second != nullptr) {
                connToUser_.erase(it->second);
            }
            connections_.erase(it);
        }
    }

    void WsConnectionManager::removeConnectionByConn(crow::websocket::connection* conn) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = connToUser_.find(conn);
        if (it != connToUser_.end()) {
            std::string userId = it->second;
            connections_.erase(userId);
            connToUser_.erase(it);
        }
    }

    std::string WsConnectionManager::getUserIdByConn(crow::websocket::connection* conn) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = connToUser_.find(conn);
        if (it != connToUser_.end()) {
            return it->second;
        }
        return "";
    }

    void WsConnectionManager::sendToUser(const std::string& userId, const std::string& message) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = connections_.find(userId);
        if (it != connections_.end() && it->second != nullptr) {
            it->second->send_text(message);
        }
    }

} // namespace transport::ws
