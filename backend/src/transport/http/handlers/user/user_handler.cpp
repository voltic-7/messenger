#include "user_handler.h"
#include <cstdint>
#include <nlohmann/json.hpp>
#include "../../../../logger/logger.h"

using json = nlohmann::json;

namespace transport::http {

    void UserHandler::registerRoutes(crow::SimpleApp& app, database::UserRepository& userRepo) {

        // Эндпоинт для получения информации о пользователе по ID: GET /api/users/<int>
        CROW_ROUTE(app, "/api/users/<int>")
            .methods(crow::HTTPMethod::GET)([&userRepo](int64_t userId) {
                try {
                    // Обращаемся напрямую к UserRepository (или через userService, если он у тебя есть)
                    auto userOpt = userRepo.findById(userId);

                    if (!userOpt.has_value()) {
                        crow::response response(crow::status::NOT_FOUND, "{\"error\": \"User not found\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    json res;
                    res["id"] = userOpt->id;
                    res["username"] = userOpt->username;
                    // Пароль, разумеется, наружу никогда не отдаем!

                    crow::response response(res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;

                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка получения пользователя {}: {}", userId, e.what());

                    crow::response response(crow::status::INTERNAL_SERVER_ERROR, "{\"error\": \"Internal server error\"}");
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });
    }

} // namespace transport::http
