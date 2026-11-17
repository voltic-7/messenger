#pragma once

#include <string>
#include <cstdint>

namespace security {

    class CryptoService {
    public:
        // Хеширование пароля (возвращает готовую строку хеша с солью)
        static std::string hashPassword(const std::string& password);

        // Проверка соответствия пароля сохраненному хешу
        static bool verifyPassword(const std::string& password, const std::string& storedHash);

        // Генерация JWT-токена для авторизации пользователя по его userId
        static std::string generateToken(const std::string& userId, const std::string& customSecret = "", uint32_t expiresInSeconds = 0);

        // Проверка JWT-токена и извлечение из него userId (если токен валиден)
        static std::string verifyToken(const std::string& token, const std::string& customSecret = "");
    };

} // namespace security
