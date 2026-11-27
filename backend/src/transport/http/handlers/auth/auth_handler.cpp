#include "auth_handler.h"
#include "transport/http/http_utils.h"
#include "security/crypto/crypto_service.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace transport::http {

void AuthHandler::registerRoutes(crow::SimpleApp& app, service::AuthService& authService, database::UserRepository& userRepo) {
    CROW_ROUTE(app, "/api/auth/register").methods(crow::HTTPMethod::POST)([&authService](const crow::request& req) {
        try {
            auto body = json::parse(req.body);
            std::string username = body.at("username").get<std::string>();
            std::string password = body.at("password").get<std::string>();
            std::string publicKey = body.value("publicKey", body.value("public_key", ""));
            std::string encryptedPrivateKey = body.value("encryptedPrivateKey", body.value("encrypted_private_key", ""));

            if (username.size() < 3 || username.size() > 50 || password.size() < 6) {
                return errorResponse(400, "Username must be 3-50 chars and password at least 6 chars");
            }

            std::string registeredUserId;
            std::string error = authService.registerUser(username, password, publicKey, encryptedPrivateKey, &registeredUserId);
            if (!error.empty()) {
                int status = (error == "Invalid RSA public key") ? 400 : 409;
                return errorResponse(status, error);
            }

            std::string token = security::CryptoService::generateToken(registeredUserId);

            json response = {
                {"message", "User registered successfully"},
                {"token", token},
                {"user", {
                    {"id", registeredUserId},
                    {"username", username},
                    {"publicKey", publicKey},
                    {"encryptedPrivateKey", encryptedPrivateKey}
                }},
                {"encryptedPrivateKey", encryptedPrivateKey}
            };
            return jsonResponse(201, response);

        } catch (const std::exception& e) {
            return errorResponse(400, std::string("Bad request: ") + e.what());
        }
    });

    CROW_ROUTE(app, "/api/auth/login").methods(crow::HTTPMethod::POST)([&authService](const crow::request& req) {
        try {
            auto body = json::parse(req.body);
            std::string username = body.at("username").get<std::string>();
            std::string password = body.at("password").get<std::string>();

            auto loginRes = authService.loginUser(username, password);
            if (!loginRes.success || !loginRes.data.has_value()) {
                std::string errMsg = loginRes.error.empty() ? "Invalid username or password" : loginRes.error;
                int statusCode = (loginRes.error == "User not found") ? 404 : 401;
                return errorResponse(statusCode, errMsg);
            }

            const auto& authData = *loginRes.data;
            json response = {
                {"token", authData.token},
                {"user", {
                    {"id", authData.userId},
                    {"username", authData.username},
                    {"publicKey", authData.publicKey},
                    {"encryptedPrivateKey", authData.encryptedPrivateKey}
                }},
                {"encryptedPrivateKey", authData.encryptedPrivateKey}
            };
            return jsonResponse(200, response);

        } catch (const std::exception& e) {
            return errorResponse(400, std::string("Bad request: ") + e.what());
        }
    });

    CROW_ROUTE(app, "/api/auth/me").methods(crow::HTTPMethod::GET)([&userRepo](const crow::request& req) {
        std::string uid = getUserIdFromAuthHeader(req);
        if (uid.empty()) {
            return errorResponse(401, "Unauthorized");
        }

        auto userOpt = userRepo.findById(uid);
        if (!userOpt.has_value()) {
            return errorResponse(404, "User not found");
        }

        json res = {
            {"user", {
                {"id", userOpt->id},
                {"username", userOpt->username},
                {"publicKey", userOpt->publicKey},
                {"encryptedPrivateKey", userOpt->encryptedPrivateKey}
            }}
        };
        return jsonResponse(200, res);
    });
}

} // namespace transport::http
