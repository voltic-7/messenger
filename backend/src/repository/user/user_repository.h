#pragma once

#include <string>
#include <optional>
#include <vector>
#include <cstdint>
#include <memory>
#include <pqxx/pqxx>
#include "../connection_pool.h"

namespace database {

    struct UserRecord {
        std::string id;
        std::string username;
        std::string passwordHash;
        std::string publicKey;
        std::string encryptedPrivateKey;
        std::string createdAt;
    };

    class UserRepository {
    private:
        std::shared_ptr<ConnectionPool> pool_;

    public:
        explicit UserRepository(ConnectionPool& pool);
        explicit UserRepository(std::string connStr);

        // Регистрация нового пользователя (сохранение хеша пароля и ключа, опционально возвращает id)
        bool createUser(const std::string& username, const std::string& passwordHash, const std::string& publicKey, const std::string& encryptedPrivateKey = "", std::string* outUserId = nullptr);

        // Поиск пользователя по логину (нужно при входе для проверки пароля)
        std::optional<UserRecord> findByUsername(const std::string& username);

        // Поиск пользователя по UUID
        std::optional<UserRecord> findById(const std::string& id);

        // Поиск пользователей по подстроке имени (для контактов/поиска)
        std::vector<UserRecord> searchUsers(const std::string& query);
    };

} // namespace database
