#include "auth_service.h"
#include "../../security/crypto/crypto_service.h"
#include "../../security/keys/key_manager.h"

namespace service {

    AuthService::AuthService(database::UserRepository& userRepo)
        : userRepo_(userRepo) {}

    std::string AuthService::registerUser(const std::string& username, const std::string& password, const std::string& publicKey, const std::string& encryptedPrivateKey, std::string* outUserId) {
        if (!publicKey.empty() && !security::KeyManager::validateUserPublicKey(publicKey)) {
            return "Invalid RSA public key";
        }

        std::string passwordHash = security::CryptoService::hashPassword(password);
        if (!userRepo_.createUser(username, passwordHash, publicKey, encryptedPrivateKey, outUserId)) {
            return "Username already exists or database error";
        }

        return "";
    }

    std::optional<AuthResult> AuthService::loginUser(const std::string& username, const std::string& password) {
        auto userOpt = userRepo_.findByUsername(username);
        if (!userOpt.has_value()) {
            return std::nullopt;
        }

        if (!security::CryptoService::verifyPassword(password, userOpt->passwordHash)) {
            return std::nullopt;
        }

        AuthResult result;
        result.token = security::CryptoService::generateToken(userOpt->id);
        result.userId = userOpt->id;
        result.username = userOpt->username;
        result.publicKey = userOpt->publicKey;
        result.encryptedPrivateKey = userOpt->encryptedPrivateKey;

        return result;
    }

} // namespace service