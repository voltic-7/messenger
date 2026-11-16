#pragma once

#include "crow.h"
#include "../hub/ws_connection_manager.h"
#include "../../../repository/message/message_repository.h"
#include "../../../repository/chat/chat_repository.h"
#include <string>

namespace transport::ws {

    class WsMessageHandler {
    public:
        explicit WsMessageHandler(WsConnectionManager& connectionManager,
                                  database::MessageRepository& messageRepo,
                                  database::ChatRepository* chatRepo = nullptr);

        void handleMessage(crow::websocket::connection& conn, const std::string& data, const std::string& senderUserId);

    private:
        WsConnectionManager& connectionManager_;
        database::MessageRepository& messageRepo_;
        database::ChatRepository* chatRepo_{nullptr};
    };

} // namespace transport::ws