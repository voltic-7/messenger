#pragma once

#include "crow.h"
#include "../hub/ws_connection_manager.h"
#include "../../../repository/message/message_repository.h"
#include <string>

namespace transport::ws {

    class WsMessageHandler {
    public:
        explicit WsMessageHandler(WsConnectionManager& connectionManager, database::MessageRepository& messageRepo);

        void handleMessage(crow::websocket::connection& conn, const std::string& data, int64_t senderUserId);

    private:
        WsConnectionManager& connectionManager_;
        database::MessageRepository& messageRepo_;
    };

} // namespace transport::ws