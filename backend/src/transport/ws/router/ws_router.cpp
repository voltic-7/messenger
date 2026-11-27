#include "ws_router.h"
#include "logger/logger.h"

namespace transport::ws {

    namespace {
        std::string getCloseCodeDescription(uint16_t code) {
            switch (code) {
                case 1000: return "Normal Closure";
                case 1001: return "Going Away";
                case 1002: return "Protocol Error";
                case 1003: return "Unsupported Data";
                case 1005: return "No Status Received";
                case 1006: return "Abnormal Closure";
                case 1007: return "Invalid Frame Payload";
                case 1008: return "Policy Violation";
                case 1009: return "Message Too Big";
                case 1010: return "Mandatory Extension Missing";
                case 1011: return "Internal Server Error";
                case 1012: return "Service Restart";
                case 1013: return "Try Again Later";
                case 1014: return "Bad Gateway";
                case 1015: return "TLS Handshake Failed";
                default:   return "Closed";
            }
        }
    }

    void WsRouter::registerRoutes(transport::AppType& app,
                                   WsConnectionManager& connectionManager,
                                   WsMessageHandler& messageHandler) {

        CROW_WEBSOCKET_ROUTE(app, "/ws")
            .onopen([](crow::websocket::connection& conn) {
                LOG_DEBUG("[WS] Socket opened ip={}", conn.get_remote_ip());
            })
            .onclose([&connectionManager](crow::websocket::connection& conn, const std::string& reason, uint16_t status_code) {
                std::string effectiveReason = reason.empty() ? getCloseCodeDescription(status_code) : reason;
                std::string userId = connectionManager.getUserIdByConn(&conn);
                connectionManager.removeConnectionByConn(&conn);

                if (status_code == 1000 || status_code == 1001 || status_code == 1005) {
                    LOG_DEBUG("[WS] Closed user={} code={} reason=\"{}\"",
                              userId.empty() ? "anonymous" : userId, status_code, effectiveReason);
                } else {
                    LOG_WARN("[WS] Abnormal close user={} code={} reason=\"{}\"",
                             userId.empty() ? "anonymous" : userId, status_code, effectiveReason);
                }
            })
            .onmessage([&connectionManager, &messageHandler](crow::websocket::connection& conn, const std::string& data, bool is_binary) {
                if (!is_binary) {
                    std::string senderId = connectionManager.getUserIdByConn(&conn);
                    messageHandler.handleMessage(conn, data, senderId);
                }
            });
    }

} // namespace transport::ws
