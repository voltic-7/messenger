#include "chat_handler.h"
#include <nlohmann/json.hpp>
#include "../../../../logger/logger.h"

using json = nlohmann::json;

namespace transport::http {

    void ChatHandler::registerRoutes(crow::SimpleApp& app, service::ChatService& chatService) {

        // Эндпоинт для создания нового чата: POST /api/chats
        CROW_ROUTE(app, "/api/chats")
            .methods(crow::HTTPMethod::POST)([&chatService](const crow::request& req) {
                try {
                    auto body = json::parse(req.body);

                    // Ожидаем массив ID участников в теле запроса: {"user_ids": [1, 2]}
                    std::vector<int64_t> userIds = body.at("user_ids").get<std::vector<int64_t>>();

                    int64_t chatId = chatService.createChat(userIds);

                    json res;
                    res["chat_id"] = chatId;
                    res["status"] = "success";

                    crow::response response(res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;

                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка создания чата: {}", e.what());

                    json err;
                    err["error"] = "Invalid request format";
                    crow::response response(crow::status::BAD_REQUEST, err.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });
    }

} // namespace transport::http