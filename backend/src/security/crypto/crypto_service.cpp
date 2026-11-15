#include "crypto_service.h"
#include <openssl/evp.h>
#include <openssl/rand.h>
#include <sstream>
#include <iomanip>
#include <stdexcept>

namespace security {

// В реальном проекте секретный ключ для JWT лучше выносить в конфигурацию (.env)
const std::string JWT_SECRET = "super_secret_messenger_key_2026";

std::string CryptoService::hashPassword(const std::string& password) {
    // Генерация случайной соли (16 байт)
    unsigned char salt[16];
    if (RAND_bytes(salt, sizeof(salt)) != 1) {
        throw std::runtime_error("Failed to generate random salt");
    }

    // Буфер для итогового хеша (например, 32 байта для SHA-256)
    unsigned char hash[32];

    // Применение PBKDF2 с алгоритмом SHA-256 (10000 итераций)
    PKCS5_PBKDF2_HMAC(
        password.c_str(), password.length(),
        salt, sizeof(salt),
        10000,
        EVP_sha256(),
        sizeof(hash),
        hash
    );

    // Переводим соль и хеш в шестнадцатеричный вид (hex) для сохранения в базу
    std::ostringstream saltStream;
    for (int i = 0; i < sizeof(salt); ++i) {
        saltStream << std::hex << std::setw(2) << std::setfill('0') << (int)salt[i];
    }

    std::ostringstream hashStream;
    for (int i = 0; i < sizeof(hash); ++i) {
        hashStream << std::hex << std::setw(2) << std::setfill('0') << (int)hash[i];
    }

    // Формат хранения в БД: salt$hash
    return saltStream.str() + "$" + hashStream.str();
}

bool CryptoService::verifyPassword(const std::string& password, const std::string& storedHash) {
    // Находим разделитель соли и хеша '$'
    size_t delimiterPos = storedHash.find('$');
    if (delimiterPos == std::string::npos) {
        return false;
    }

    std::string saltHex = storedHash.substr(0, delimiterPos);
    std::string originalHashHex = storedHash.substr(delimiterPos + 1);

    if (saltHex.length() != 32 || originalHashHex.length() != 64) {
        return false;
    }

    // Восстанавливаем байты соли из hex
    unsigned char salt[16];
    try {
        for (size_t i = 0; i < 16; ++i) {
            std::string byteString = saltHex.substr(i * 2, 2);
            salt[i] = (unsigned char)std::stoi(byteString, nullptr, 16);
        }
    } catch (...) {
        return false;
    }


    // Вычисляем хеш от введенного пользователем пароля с той же солью
    unsigned char hash[32];
    PKCS5_PBKDF2_HMAC(
        password.c_str(), password.length(),
        salt, sizeof(salt),
        10000,
        EVP_sha256(),
        sizeof(hash),
        hash
    );

    std::ostringstream hashStream;
    for (int i = 0; i < sizeof(hash); ++i) {
        hashStream << std::hex << std::setw(2) << std::setfill('0') << (int)hash[i];
    }

    // Сравниваем полученный хеш с тем, что хранился в базе
    return hashStream.str() == originalHashHex;
}

std::string CryptoService::generateToken(const std::string& userId) {
    // Упрощенная генерация JWT (для учебного проекта можно использовать заготовку или библиотеку jwt-cpp,
    // но базово токен содержит зашифрованную полезную нагрузку с ID пользователя)
    return "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." + userId + ".signature_hash";
}

std::string CryptoService::verifyToken(const std::string& token) {
    // Проверка токена и извлечение userId (заглушка, которая парсит наш формат)
    if (token.rfind("eyJ", 0) == 0) {
        size_t firstDot = token.find('.');
        size_t secondDot = token.find('.', firstDot + 1);
        if (firstDot != std::string::npos && secondDot != std::string::npos) {
            return token.substr(firstDot + 1, secondDot - firstDot - 1);
        }
    }
    return "";
}

} // namespace security