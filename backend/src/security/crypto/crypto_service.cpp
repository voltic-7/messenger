#include "crypto_service.h"
#include "config/config.h"
#include <openssl/evp.h>
#include <openssl/hmac.h>
#include <openssl/rand.h>
#include <openssl/crypto.h>
#include <nlohmann/json.hpp>
#include <sstream>
#include <iomanip>
#include <stdexcept>
#include <chrono>

using json = nlohmann::json;

namespace security {

namespace {

    std::string base64Encode(const unsigned char* data, size_t len) {
        size_t out_len = 4 * ((len + 2) / 3);
        std::string out(out_len, '\0');
        int written = EVP_EncodeBlock(reinterpret_cast<unsigned char*>(&out[0]), data, static_cast<int>(len));
        if (written < 0) return "";
        out.resize(written);
        return out;
    }

    std::string base64UrlEncode(const unsigned char* data, size_t len) {
        std::string b64 = base64Encode(data, len);
        for (char& c : b64) {
            if (c == '+') c = '-';
            else if (c == '/') c = '_';
        }
        while (!b64.empty() && b64.back() == '=') {
            b64.pop_back();
        }
        return b64;
    }

    std::string base64UrlEncode(const std::string& input) {
        return base64UrlEncode(reinterpret_cast<const unsigned char*>(input.data()), input.size());
    }

    std::string base64UrlDecode(std::string b64url) {
        for (char& c : b64url) {
            if (c == '-') c = '+';
            else if (c == '_') c = '/';
        }
        while (b64url.size() % 4 != 0) {
            b64url.push_back('=');
        }
        std::string out(b64url.size(), '\0');
        int len = EVP_DecodeBlock(reinterpret_cast<unsigned char*>(&out[0]),
                                  reinterpret_cast<const unsigned char*>(b64url.data()),
                                  static_cast<int>(b64url.size()));
        if (len < 0) return "";

        int pad = 0;
        if (b64url.size() >= 2) {
            if (b64url[b64url.size() - 1] == '=') pad++;
            if (b64url[b64url.size() - 2] == '=') pad++;
        }
        out.resize(len - pad);
        return out;
    }

    std::string hmacSha256(const std::string& data, const std::string& key) {
        unsigned char md[EVP_MAX_MD_SIZE];
        unsigned int md_len = 0;
        HMAC(EVP_sha256(), key.data(), static_cast<int>(key.size()),
             reinterpret_cast<const unsigned char*>(data.data()), data.size(),
             md, &md_len);
        return std::string(reinterpret_cast<const char*>(md), md_len);
    }

}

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
    for (size_t i = 0; i < sizeof(salt); ++i) {
        saltStream << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(salt[i]);
    }

    std::ostringstream hashStream;
    for (size_t i = 0; i < sizeof(hash); ++i) {
        hashStream << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(hash[i]);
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
            salt[i] = static_cast<unsigned char>(std::stoi(byteString, nullptr, 16));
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
    for (size_t i = 0; i < sizeof(hash); ++i) {
        hashStream << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(hash[i]);
    }

    std::string calculatedHashHex = hashStream.str();
    if (calculatedHashHex.size() != originalHashHex.size()) {
        return false;
    }

    // Сравниваем полученный хеш с тем, что хранился в базе
    return CRYPTO_memcmp(calculatedHashHex.data(), originalHashHex.data(), calculatedHashHex.size()) == 0;
}

std::string CryptoService::generateToken(const std::string& userId, const std::string& customSecret, uint32_t expiresInSeconds) {
    std::string secret = customSecret.empty() ? GetConfig().security.jwt_secret : customSecret;
    if (secret.empty()) {
        secret = "dev_jwt_secret_key_change_me_in_production_min_32_chars";
    }

    uint32_t duration = (expiresInSeconds == 0) ? GetConfig().security.jwt_expires_in : expiresInSeconds;
    if (duration == 0) {
        duration = 86400;
    }

    auto now = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()
    ).count();

    json header = {
        {"alg", "HS256"},
        {"typ", "JWT"}
    };

    json payload = {
        {"sub", userId},
        {"iat", now},
        {"exp", now + duration}
    };

    std::string headerB64 = base64UrlEncode(header.dump());
    std::string payloadB64 = base64UrlEncode(payload.dump());
    std::string signingInput = headerB64 + "." + payloadB64;

    std::string rawSig = hmacSha256(signingInput, secret);
    std::string sigB64 = base64UrlEncode(reinterpret_cast<const unsigned char*>(rawSig.data()), rawSig.size());

    return signingInput + "." + sigB64;
}

std::string CryptoService::verifyToken(const std::string& token, const std::string& customSecret) {
    if (token.empty()) return "";

    std::string secret = customSecret.empty() ? GetConfig().security.jwt_secret : customSecret;
    if (secret.empty()) {
        secret = "dev_jwt_secret_key_change_me_in_production_min_32_chars";
    }

    size_t firstDot = token.find('.');
    if (firstDot == std::string::npos) return "";

    size_t secondDot = token.find('.', firstDot + 1);
    if (secondDot == std::string::npos) return "";

    if (token.find('.', secondDot + 1) != std::string::npos) {
        return "";
    }

    std::string headerB64 = token.substr(0, firstDot);
    std::string payloadB64 = token.substr(firstDot + 1, secondDot - firstDot - 1);
    std::string sigB64 = token.substr(secondDot + 1);

    std::string signingInput = headerB64 + "." + payloadB64;
    std::string expectedRawSig = hmacSha256(signingInput, secret);
    std::string expectedSigB64 = base64UrlEncode(reinterpret_cast<const unsigned char*>(expectedRawSig.data()), expectedRawSig.size());

    if (sigB64.size() != expectedSigB64.size()) {
        return "";
    }
    if (CRYPTO_memcmp(sigB64.data(), expectedSigB64.data(), sigB64.size()) != 0) {
        return "";
    }

    try {
        std::string payloadJsonStr = base64UrlDecode(payloadB64);
        auto payload = json::parse(payloadJsonStr);

        auto now = std::chrono::duration_cast<std::chrono::seconds>(
            std::chrono::system_clock::now().time_since_epoch()
        ).count();

        if (payload.contains("exp")) {
            auto exp = payload["exp"].get<int64_t>();
            if (exp < now) {
                return "";
            }
        }

        return payload.value("sub", "");
    } catch (...) {
        return "";
    }
}

} // namespace security
