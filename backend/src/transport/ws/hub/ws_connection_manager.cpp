#include "ws_connection_manager.h"
#include "logger/logger.h"

namespace transport::ws {

    void WsConnectionManager::addConnection(const std::string& userId, crow::websocket::connection* conn) {
        if (!conn || userId.empty()) return;
        std::lock_guard<std::mutex> lock(mutex_);

        auto it = connToUser_.find(conn);
        if (it != connToUser_.end()) {
            const std::string& oldUid = it->second;
            if (oldUid != userId) {
                auto uIt = userConnections_.find(oldUid);
                if (uIt != userConnections_.end()) {
                    uIt->second.erase(conn);
                    if (uIt->second.empty()) {
                        userConnections_.erase(uIt);
                    }
                }
            }
        }

        connToUser_[conn] = userId;
        userConnections_[userId].insert(conn);
        LOG_INFO("[WebSocket] User {} connected (active connections: {})", userId, userConnections_[userId].size());
    }

    void WsConnectionManager::removeConnection(const std::string& userId) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto uIt = userConnections_.find(userId);
        if (uIt != userConnections_.end()) {
            for (auto* conn : uIt->second) {
                if (conn != nullptr) {
                    connToUser_.erase(conn);
                }
            }
            userConnections_.erase(uIt);
            LOG_INFO("[WebSocket] User {} removed from connection manager", userId);
        }
    }

    void WsConnectionManager::removeConnectionByConn(crow::websocket::connection* conn) {
        if (!conn) return;
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = connToUser_.find(conn);
        if (it != connToUser_.end()) {
            std::string userId = it->second;
            connToUser_.erase(it);

            auto uIt = userConnections_.find(userId);
            if (uIt != userConnections_.end()) {
                uIt->second.erase(conn);
                size_t remaining = uIt->second.size();
                if (remaining == 0) {
                    userConnections_.erase(uIt);
                    LOG_INFO("[WebSocket] User {} is now completely offline", userId);
                } else {
                    LOG_INFO("[WebSocket] Connection closed for user {} (remaining active connections: {})", userId, remaining);
                }
            }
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
        if (userId.empty()) return;
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = userConnections_.find(userId);
        if (it != userConnections_.end()) {
            for (auto* conn : it->second) {
                if (conn != nullptr) {
                    try {
                        conn->send_text(message);
                    } catch (const std::exception& e) {
                        LOG_WARN("[WebSocket] Failed to send message to connection of user {}: {}", userId, e.what());
                    }
                }
            }
        }
    }

    bool WsConnectionManager::isUserOnline(const std::string& userId) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = userConnections_.find(userId);
        return (it != userConnections_.end() && !it->second.empty());
    }

} // namespace transport::ws
