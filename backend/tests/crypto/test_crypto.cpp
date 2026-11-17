#include "security/crypto/crypto_service.h"
#include <iostream>
#include <cassert>
#include <thread>
#include <chrono>

void testPasswordHashing() {
    std::cout << "[TEST] Тестирование хеширования паролей PBKDF2... " << std::flush;
    std::string password = "MySecurePassword123!";
    std::string hash = security::CryptoService::hashPassword(password);

    assert(!hash.empty());
    assert(hash.find('$') != std::string::npos);

    assert(security::CryptoService::verifyPassword(password, hash) == true);
    assert(security::CryptoService::verifyPassword("WrongPassword", hash) == false);
    assert(security::CryptoService::verifyPassword("", hash) == false);

    std::cout << "OK" << std::endl;
}

void testJwtGenerationAndVerification() {
    std::cout << "[TEST] Тестирование генерации и валидации JWT (RFC 7519 HS256)... " << std::flush;

    std::string userId = "11111111-2222-3333-4444-555555555555";
    std::string secret = "test_custom_secret_key_32_bytes_long!!";

    std::string token = security::CryptoService::generateToken(userId, secret, 3600);
    assert(!token.empty());

    size_t firstDot = token.find('.');
    size_t secondDot = token.find('.', firstDot + 1);
    assert(firstDot != std::string::npos);
    assert(secondDot != std::string::npos);
    assert(token.find('.', secondDot + 1) == std::string::npos);

    std::string verifiedUserId = security::CryptoService::verifyToken(token, secret);
    assert(verifiedUserId == userId);

    std::cout << "OK" << std::endl;
}

void testJwtTamperingProtection() {
    std::cout << "[TEST] Тестирование защиты от подделки JWT сигнатуры... " << std::flush;

    std::string userId = "user-alice-uuid";
    std::string secret = "test_custom_secret_key_32_bytes_long!!";

    std::string token = security::CryptoService::generateToken(userId, secret, 3600);

    std::string tamperedToken = token.substr(0, token.size() - 2) + "xx";
    assert(security::CryptoService::verifyToken(tamperedToken, secret).empty());

    assert(security::CryptoService::verifyToken(token, "wrong_secret_key_abcdefghijklmnop").empty());
    assert(security::CryptoService::verifyToken("eyJhbGciOiJIUzI1NiJ9.user-bob-uuid.fake_signature", secret).empty());
    assert(security::CryptoService::verifyToken("not_even_a_jwt", secret).empty());
    assert(security::CryptoService::verifyToken("", secret).empty());

    std::cout << "OK" << std::endl;
}

void testJwtExpiration() {
    std::cout << "[TEST] Тестирование срока жизни JWT (expiration)... " << std::flush;

    std::string userId = "temp-user";
    std::string secret = "test_custom_secret_key_32_bytes_long!!";

    std::string token = security::CryptoService::generateToken(userId, secret, 1);
    assert(security::CryptoService::verifyToken(token, secret) == userId);

    std::this_thread::sleep_for(std::chrono::seconds(2));

    assert(security::CryptoService::verifyToken(token, secret).empty());

    std::cout << "OK" << std::endl;
}

int main() {
    std::cout << "\n==========================================" << std::endl;
    std::cout << "   RUNNING MESSENGER CRYPTO & JWT TESTS   " << std::endl;
    std::cout << "==========================================" << std::endl;

    try {
        testPasswordHashing();
        testJwtGenerationAndVerification();
        testJwtTamperingProtection();
        testJwtExpiration();

        std::cout << "\n>>> ALL CRYPTO TESTS PASSED SUCCESSFULLY! <<<\n" << std::endl;
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "\n[FAIL] Exception during tests: " << e.what() << std::endl;
        return 1;
    }
}
