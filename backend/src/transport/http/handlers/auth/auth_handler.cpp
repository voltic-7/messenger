#include "auth_handler.h"
#include "../../../../security/keys/key_manager.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace transport::http {

void AuthHandler::registerRoutes(crow::SimpleApp& app, service::AuthService& authService) {

    // 1. Получение публичного ключа сервера
    CROW_ROUTE(app, "/api/crypto/server-key").methods(crow::HTTPMethod::GET)([]() {
        json response;
        response["public_key"] = security::KeyManager::getServerPublicKey();
        return crow::response(200, response.dump());
    });

    // 2. Регистрация
    CROW_ROUTE(app, "/api/auth/register").methods(crow::HTTPMethod::POST)([&authService](const crow::request& req) {
        try {
            auto body = json::parse(req.body);
            std::string username = body.at("username").get<std::string>();
            std::string password = body.at("password").get<std::string>();
            std::string publicKey = body.at("public_key").get<std::string>();

            std::string error = authService.registerUser(username, password, publicKey);
            if (!error.empty()) {
                json errJson;
                errJson["error"] = error;
                int status = (error == "Invalid RSA public key") ? 400 : 409;
                return crow::response(status, errJson.dump());
            }

            return crow::response(201, R"({"message": "User registered successfully"})");
        } catch (const std::exception& e) {
            json errJson;
            errJson["error"] = std::string("Bad request: ") + e.what();
            return crow::response(400, errJson.dump());
        }
    });

    // 3. Логин
    CROW_ROUTE(app, "/api/auth/login").methods(crow::HTTPMethod::POST)([&authService](const crow::request& req) {
        try {
            auto body = json::parse(req.body);
            std::string username = body.at("username").get<std::string>();
            std::string password = body.at("password").get<std::string>();

            auto authResultOpt = authService.loginUser(username, password);
            if (!authResultOpt.has_value()) {
                return crow::response(401, R"({"error": "Invalid username or password"})");
            }

            json response;
            response["token"] = authResultOpt->token;
            response["user_id"] = authResultOpt->userId;
            response["username"] = authResultOpt->username;

            return crow::response(200, response.dump());
        } catch (const std::exception& e) {
            json errJson;
            errJson["error"] = std::string("Bad request: ") + e.what();
            return crow::response(400, errJson.dump());
        }
    });
}

} // namespace transport::http