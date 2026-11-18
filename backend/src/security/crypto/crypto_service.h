#pragma once

#include <string>
#include <cstdint>

namespace security {

    class CryptoService {
    public:
        // Hash password with salt
        static std::string hashPassword(const std::string& password);

        // Verify password against stored hash
        static bool verifyPassword(const std::string& password, const std::string& storedHash);

        // Generate JWT token for user authorization by userId
        static std::string generateToken(const std::string& userId, const std::string& customSecret = "", uint32_t expiresInSeconds = 0);

        // Verify JWT token and extract userId if valid
        static std::string verifyToken(const std::string& token, const std::string& customSecret = "");
    };

} // namespace security
