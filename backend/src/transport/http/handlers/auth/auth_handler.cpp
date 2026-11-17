#include "auth_handler.h"
#include "security/keys/key_manager.h"
#include "security/crypto/crypto_service.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace transport::http {

void AuthHandler::registerRoutes(crow::SimpleApp& app, service::AuthService& authService, database::UserRepository& userRepo) {

    // 1. Получение публичного ключа сервера (/api/crypto/server-key и алиас /api/auth/server-key)
    auto serverKeyHandler = []() {
        std::string serverKey = security::KeyManager::getServerPublicKey();
        json response;
        response["public_key"] = serverKey;
        response["publicKey"] = serverKey;
        response["keyId"] = "server-key-1";

        crow::response resp(200, response.dump());
        resp.add_header("Content-Type", "application/json");
        resp.add_header("Access-Control-Allow-Origin", "*");
        return resp;
    };

    CROW_ROUTE(app, "/api/crypto/server-key").methods(crow::HTTPMethod::GET)(serverKeyHandler);
    CROW_ROUTE(app, "/api/auth/server-key").methods(crow::HTTPMethod::GET)(serverKeyHandler);

    // 2. Регистрация
    CROW_ROUTE(app, "/api/auth/register").methods(crow::HTTPMethod::POST)([&authService](const crow::request& req) {
        try {
            auto body = json::parse(req.body);
            std::string username = body.at("username").get<std::string>();
            std::string password = body.at("password").get<std::string>();
            std::string publicKey = body.value("public_key", body.value("publicKey", ""));
            std::string encryptedPrivateKey = body.value("encrypted_private_key", body.value("encryptedPrivateKey", ""));

            std::string registeredUserId = "";
            std::string error = authService.registerUser(username, password, publicKey, encryptedPrivateKey, &registeredUserId);
            if (!error.empty()) {
                json errJson;
                errJson["error"] = error;
                int status = (error == "Invalid RSA public key") ? 400 : 409;
                crow::response resp(status, errJson.dump());
                resp.add_header("Content-Type", "application/json");
                resp.add_header("Access-Control-Allow-Origin", "*");
                return resp;
            }

            // Автоматически авторизуем зарегистрированного пользователя
            auto authResultOpt = authService.loginUser(username, password);

            json response;
            response["message"] = "User registered successfully";
            if (authResultOpt.has_value()) {
                response["token"] = authResultOpt->token;
                response["user"] = {
                    {"id", authResultOpt->userId},
                    {"username", authResultOpt->username},
                    {"publicKey", publicKey},
                    {"encryptedPrivateKey", authResultOpt->encryptedPrivateKey}
                };
                response["user_id"] = authResultOpt->userId;
                response["username"] = authResultOpt->username;
                response["serverPublicKey"] = security::KeyManager::getServerPublicKey();
                response["encryptedPrivateKey"] = authResultOpt->encryptedPrivateKey;
                response["encrypted_private_key"] = authResultOpt->encryptedPrivateKey;
            }

            crow::response resp(201, response.dump());
            resp.add_header("Content-Type", "application/json");
            resp.add_header("Access-Control-Allow-Origin", "*");
            return resp;

        } catch (const std::exception& e) {
            json errJson;
            errJson["error"] = std::string("Bad request: ") + e.what();
            crow::response resp(400, errJson.dump());
            resp.add_header("Content-Type", "application/json");
            resp.add_header("Access-Control-Allow-Origin", "*");
            return resp;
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
                crow::response resp(401, R"({"error": "Invalid username or password"})");
                resp.add_header("Content-Type", "application/json");
                resp.add_header("Access-Control-Allow-Origin", "*");
                return resp;
            }

            json response;
            response["token"] = authResultOpt->token;
            response["user"] = {
                {"id", authResultOpt->userId},
                {"username", authResultOpt->username},
                {"publicKey", authResultOpt->publicKey},
                {"encryptedPrivateKey", authResultOpt->encryptedPrivateKey}
            };
            response["user_id"] = authResultOpt->userId;
            response["username"] = authResultOpt->username;
            response["serverPublicKey"] = security::KeyManager::getServerPublicKey();
            response["encryptedPrivateKey"] = authResultOpt->encryptedPrivateKey;
            response["encrypted_private_key"] = authResultOpt->encryptedPrivateKey;

            crow::response resp(200, response.dump());
            resp.add_header("Content-Type", "application/json");
            resp.add_header("Access-Control-Allow-Origin", "*");
            return resp;

        } catch (const std::exception& e) {
            json errJson;
            errJson["error"] = std::string("Bad request: ") + e.what();
            crow::response resp(400, errJson.dump());
            resp.add_header("Content-Type", "application/json");
            resp.add_header("Access-Control-Allow-Origin", "*");
            return resp;
        }
    });

    // 4. Текущий профиль пользователя (/api/auth/me)
    CROW_ROUTE(app, "/api/auth/me").methods(crow::HTTPMethod::GET)([&userRepo](const crow::request& req) {
        std::string authHeader = req.get_header_value("Authorization");
        std::string token = "";
        if (authHeader.rfind("Bearer ", 0) == 0) {
            token = authHeader.substr(7);
        }

        std::string uid = security::CryptoService::verifyToken(token);
        if (uid.empty()) {
            crow::response resp(401, "{\"error\": \"Unauthorized\"}");
            resp.add_header("Content-Type", "application/json");
            resp.add_header("Access-Control-Allow-Origin", "*");
            return resp;
        }

        auto userOpt = userRepo.findById(uid);
        if (!userOpt.has_value()) {
            crow::response resp(404, "{\"error\": \"User not found\"}");
            resp.add_header("Content-Type", "application/json");
            resp.add_header("Access-Control-Allow-Origin", "*");
            return resp;
        }

        json res;
        res["user"] = {
            {"id", userOpt->id},
            {"username", userOpt->username},
            {"publicKey", userOpt->publicKey},
            {"encryptedPrivateKey", userOpt->encryptedPrivateKey}
        };
        res["encryptedPrivateKey"] = userOpt->encryptedPrivateKey;
        res["encrypted_private_key"] = userOpt->encryptedPrivateKey;

        crow::response resp(200, res.dump());
        resp.add_header("Content-Type", "application/json");
        resp.add_header("Access-Control-Allow-Origin", "*");
        return resp;
    });
}

} // namespace transport::http
