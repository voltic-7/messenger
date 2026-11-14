#include "auth_service.h"
#include "../../security/crypto/crypto_service.h"
#include "../../security/keys/key_manager.h"

namespace service {

    AuthService::AuthService(database::UserRepository& userRepo)
        : userRepo_(userRepo) {}

    std::string AuthService::registerUser(const std::string& username, const std::string& password, const std::string& publicKey) {
        // 1. Проверяем, что клиент прислал корректный публичный RSA-ключ
        if (!security::KeyManager::validateUserPublicKey(publicKey)) {
            return "Invalid RSA public key";
        }

        // 2. Хешируем пароль с генерацией случайной соли (формат: соль$хеш)
        std::string passwordHash = security::CryptoService::hashPassword(password);

        // 3. Сохраняем нового пользователя в PostgreSQL через репозиторий
        if (!userRepo_.createUser(username, passwordHash, publicKey)) {
            return "Username already exists or database error";
        }

        // Возвращаем пустую строку как сигнал успешной регистрации
        return "";
    }

    std::optional<AuthResult> AuthService::loginUser(const std::string& username, const std::string& password) {
        // 1. Ищем пользователя в базе данных по логину
        auto userOpt = userRepo_.findByUsername(username);
        if (!userOpt.has_value()) {
            return std::nullopt;
        }

        // 2. Извлекаем соль из сохранённого хеша и сверяем введённый пароль
        if (!security::CryptoService::verifyPassword(password, userOpt->passwordHash)) {
            return std::nullopt;
        }

        // 3. Генерируем токен авторизации и собираем результат для ответа клиенту
        AuthResult result;
        result.token = security::CryptoService::generateToken(std::to_string(userOpt->id));
        result.userId = userOpt->id;
        result.username = userOpt->username;

        return result;
    }

} // namespace service