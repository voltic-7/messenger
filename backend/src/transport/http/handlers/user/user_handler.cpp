#include "user_handler.h"
#include <nlohmann/json.hpp>
#include "logger/logger.h"

using json = nlohmann::json;

namespace transport::http {

    void UserHandler::registerRoutes(crow::SimpleApp& app, database::UserRepository& userRepo) {

        // 1. Поиск пользователей: GET /api/users?query=... или ?q=...
        CROW_ROUTE(app, "/api/users")
            .methods(crow::HTTPMethod::GET)([&userRepo](const crow::request& req) {
                try {
                    const char* qParam = req.url_params.get("query");
                    if (!qParam) qParam = req.url_params.get("q");
                    std::string query = qParam ? qParam : "";

                    auto users = userRepo.searchUsers(query);

                    json res = json::array();
                    for (const auto& u : users) {
                        json item;
                        item["id"] = u.id;
                        item["user_id"] = u.id;
                        item["username"] = u.username;
                        item["publicKey"] = u.publicKey;
                        item["public_key"] = u.publicKey;
                        item["createdAt"] = u.createdAt;
                        res.push_back(item);
                    }

                    crow::response response(res.dump());
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Ошибка поиска пользователей: {}", e.what());

                    crow::response response(crow::status::INTERNAL_SERVER_ERROR, "{\"error\": \"Internal server error\"}");
                    response.add_header("Content-Type", "application/json");
                    response.add_header("Access-Control-Allow-Origin", "*");
                    return response;
                }
            });

        // 2. Получение публичного ключа пользователя (из диаграммы sequence.dot: GET /api/crypto/public-key?user_id=...)
        auto publicKeyHandler = [&userRepo](const crow::request& req) {
            const char* uidParam = req.url_params.get("user_id");
            if (!uidParam) uidParam = req.url_params.get("userId");
            if (!uidParam) uidParam = req.url_params.get("username");

            std::string target = uidParam ? uidParam : "";
            if (target.empty()) {
                crow::response response(crow::status::BAD_REQUEST, "{\"error\": \"Missing user_id parameter\"}");
                response.add_header("Content-Type", "application/json");
                response.add_header("Access-Control-Allow-Origin", "*");
                return response;
            }

            auto userOpt = userRepo.findById(target);
            if (!userOpt.has_value()) {
                userOpt = userRepo.findByUsername(target);
            }

            if (!userOpt.has_value()) {
                crow::response response(crow::status::NOT_FOUND, "{\"error\": \"User not found\"}");
                response.add_header("Content-Type", "application/json");
                response.add_header("Access-Control-Allow-Origin", "*");
                return response;
            }

            json res;
            res["user_id"] = userOpt->id;
            res["id"] = userOpt->id;
            res["username"] = userOpt->username;
            res["public_key"] = userOpt->publicKey;
            res["publicKey"] = userOpt->publicKey;

            crow::response response(res.dump());
            response.add_header("Content-Type", "application/json");
            response.add_header("Access-Control-Allow-Origin", "*");
            return response;
        };

        CROW_ROUTE(app, "/api/crypto/public-key").methods(crow::HTTPMethod::GET)(publicKeyHandler);
        CROW_ROUTE(app, "/crypto/public-key").methods(crow::HTTPMethod::GET)(publicKeyHandler);

        // 3. Получение информации о пользователе по UUID: GET /api/users/<string>
        CROW_ROUTE(app, "/api/users/<string>")
            .methods(crow::HTTPMethod::GET)([&userRepo](const std::string& userId) {
                try {
                    auto userOpt = userRepo.findById(userId);
                    if (!userOpt.has_value()) {
                        userOpt = userRepo.findByUsername(userId);
                    }

                    if (!userOpt.has_value()) {
                        crow::response response(crow::status::NOT_FOUND, "{\"error\": \"User not found\"}");
                        response.add_header("Content-Type", "application/json");
                        response.add_header("Access-Control-Allow-Origin", "*");
                        return response;
                    }

                    json res;
                    res["id"] = userOpt->id;
                    res["user_id"] = userOpt->id;
                    res["username"] = userOpt->username;
                    res["publicKey"] = userOpt->publicKey;
                    res["public_key"] = userOpt->publicKey;
                    res["createdAt"] = userOpt->createdAt;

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

