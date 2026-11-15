#include "ws_connection_manager.h"

namespace transport::ws {

    void WsConnectionManager::addConnection(int64_t userId, crow::websocket::connection* conn) {
        std::lock_guard<std::mutex> lock(mutex_);
        connections_[userId] = conn;
    }

    void WsConnectionManager::removeConnection(int64_t userId) {
        std::lock_guard<std::mutex> lock(mutex_);
        connections_.erase(userId);
    }

    void WsConnectionManager::sendToUser(int64_t userId, const std::string& message) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = connections_.find(userId);
        if (it != connections_.end() && it->second != nullptr) {
            it->second->send_text(message);
        }
    }

} // namespace transport::ws