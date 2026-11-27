#include "user_handler.h"
#include "transport/http/http_utils.h"
#include "logger/logger.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace transport::http {

    void UserHandler::registerRoutes(transport::AppType& app, database::UserRepository& userRepo) {

        CROW_ROUTE(app, "/api/users")
            .methods(crow::HTTPMethod::GET)([&userRepo](const crow::request& req) {
                try {
                    const char* qParam = req.url_params.get("query");
                    if (!qParam) qParam = req.url_params.get("q");
                    std::string query = qParam ? qParam : "";

                    auto users = userRepo.searchUsers(query);
                    json res = json::array();
                    for (const auto& u : users) {
                        res.push_back(userToJson(u));
                    }
                    return jsonResponse(200, res);
                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Search users failed error=\"{}\"", e.what());
                    return errorResponse(500, "Internal server error");
                }
            });

        auto publicKeyHandler = [&userRepo](const crow::request& req) {
            const char* uidParam = req.url_params.get("userId");
            if (!uidParam) uidParam = req.url_params.get("user_id");
            if (!uidParam) uidParam = req.url_params.get("username");

            std::string target = uidParam ? uidParam : "";
            if (target.empty()) {
                return errorResponse(400, "Missing userId parameter");
            }

            auto userOpt = userRepo.findById(target);
            if (!userOpt.has_value()) {
                userOpt = userRepo.findByUsername(target);
            }

            if (!userOpt.has_value()) {
                return errorResponse(404, "User not found");
            }

            json res = {
                {"id", userOpt->id},
                {"userId", userOpt->id},
                {"username", userOpt->username},
                {"publicKey", userOpt->publicKey}
            };
            return jsonResponse(200, res);
        };

        CROW_ROUTE(app, "/api/crypto/public-key").methods(crow::HTTPMethod::GET)(publicKeyHandler);
        CROW_ROUTE(app, "/crypto/public-key").methods(crow::HTTPMethod::GET)(publicKeyHandler);

        CROW_ROUTE(app, "/api/users/<string>")
            .methods(crow::HTTPMethod::GET)([&userRepo](const std::string& userId) {
                try {
                    auto userOpt = userRepo.findById(userId);
                    if (!userOpt.has_value()) {
                        userOpt = userRepo.findByUsername(userId);
                    }

                    if (!userOpt.has_value()) {
                        return errorResponse(404, "User not found");
                    }

                    return jsonResponse(200, userToJson(*userOpt));
                } catch (const std::exception& e) {
                    LOG_ERROR("[HTTP] Get user failed user={} error=\"{}\"", userId, e.what());
                    return errorResponse(500, "Internal server error");
                }
            });
    }

} // namespace transport::http
