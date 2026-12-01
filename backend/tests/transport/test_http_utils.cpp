#include "transport/http/http_utils.h"
#include "security/crypto/crypto_service.h"
#include "test_utils.h"

#include <nlohmann/json.hpp>

using json = nlohmann::json;

int main() {
    std::cout << "Running HTTP utils tests..." << std::endl;

    try {
        runTest("Формирование JSON и error ответов", []() {
            auto okResp = transport::http::jsonResponse(201, {{"ok", true}});
            TEST_CHECK(okResp.code == 201);
            TEST_CHECK(okResp.get_header_value("Content-Type") == "application/json");
            TEST_CHECK(!okResp.get_header_value("Access-Control-Allow-Origin").empty());
            TEST_CHECK(json::parse(okResp.body).at("ok") == true);

            auto errResp = transport::http::errorResponse(403, "Forbidden");
            TEST_CHECK(errResp.code == 403);
            TEST_CHECK(json::parse(errResp.body).at("error") == "Forbidden");
        });

        runTest("Извлечение userId из заголовка Authorization", []() {
            const std::string userId = "11111111-2222-3333-4444-555555555555";
            const std::string token = security::CryptoService::generateToken(userId);

            crow::request validReq;
            validReq.add_header("Authorization", "Bearer " + token);
            TEST_CHECK(transport::http::getUserIdFromAuthHeader(validReq) == userId);

            crow::request emptyReq;
            TEST_CHECK(transport::http::getUserIdFromAuthHeader(emptyReq).empty());

            crow::request basicReq;
            basicReq.add_header("Authorization", "Basic abc123");
            TEST_CHECK(transport::http::getUserIdFromAuthHeader(basicReq).empty());

            crow::request badTokenReq;
            badTokenReq.add_header("Authorization", "Bearer invalid.jwt.token");
            TEST_CHECK(transport::http::getUserIdFromAuthHeader(badTokenReq).empty());
        });

        runTest("Сериализация пользователя без утечки секретов", []() {
            database::UserRecord user;
            user.id = "u-1";
            user.username = "alice";
            user.passwordHash = "secret_salt$secret_hash";
            user.publicKey = "PUBLIC_KEY_PEM";
            user.encryptedPrivateKey = "SECRET_ENCRYPTED_PRIVATE_KEY";
            user.createdAt = "2026-12-01T10:00:00.000Z";

            json data = transport::http::userToJson(user);
            TEST_CHECK(data.at("id") == "u-1");
            TEST_CHECK(data.at("username") == "alice");
            TEST_CHECK(data.at("publicKey") == "PUBLIC_KEY_PEM");
            TEST_CHECK(data.at("createdAt") == "2026-12-01T10:00:00.000Z");
            TEST_CHECK(!data.contains("passwordHash"));
            TEST_CHECK(!data.contains("encryptedPrivateKey"));
        });

        runTest("Сериализация сообщения и чата", []() {
            database::MessageModel unreadMsg;
            unreadMsg.id = "m-1";
            unreadMsg.senderId = "u-1";
            unreadMsg.senderUsername = "alice";
            unreadMsg.chatId = "c-1";
            unreadMsg.content = "encrypted-payload";
            unreadMsg.createdAt = "2026-12-01T10:01:00.000Z";
            unreadMsg.isRead = false;

            json unreadJson = transport::http::messageToJson(unreadMsg);
            TEST_CHECK(unreadJson.at("isRead") == false);
            TEST_CHECK(unreadJson.at("status") == "sent");

            unreadMsg.isRead = true;
            json readJson = transport::http::messageToJson(unreadMsg);
            TEST_CHECK(readJson.at("isRead") == true);
            TEST_CHECK(readJson.at("status") == "read");

            database::ChatRecord chat;
            chat.id = "c-1";
            chat.isGroup = true;
            chat.name = "Team";
            chat.unreadCount = 2;
            chat.members.push_back({"u-1", "alice", "PEM"});

            json emptyChatJson = transport::http::chatToJson(chat);
            TEST_CHECK(!emptyChatJson.contains("lastMessage"));
            TEST_CHECK(emptyChatJson.at("members").size() == 1);

            chat.lastMessageId = "m-1";
            chat.lastMessageContent = "cipher";
            json fullChatJson = transport::http::chatToJson(chat);
            TEST_CHECK(fullChatJson.contains("lastMessage"));
            TEST_CHECK(fullChatJson.at("lastMessage").at("id") == "m-1");
            TEST_CHECK(fullChatJson.at("lastMessage").at("content") == "cipher");
        });

        std::cout << "All HTTP utils tests passed." << std::endl;
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "\n[FAIL] " << e.what() << std::endl;
        return 1;
    }
}
