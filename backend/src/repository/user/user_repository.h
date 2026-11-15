#pragma once

#include <string>
#include <optional>
#include <cstdint>
#include <pqxx/pqxx>

namespace database {

    struct UserRecord {
        int id;
        std::string username;
        std::string passwordHash;
        std::string publicKey;
    };

    class UserRepository {
    private:
        std::string connectionString_;

    public:
        explicit UserRepository(std::string connStr);

        // Регистрация нового пользователя (сохранение хеша пароля и ключа)
        bool createUser(const std::string& username, const std::string& passwordHash, const std::string& publicKey);

        // Поиск пользователя по логину (нужно при входе для проверки пароля)
        std::optional<UserRecord> findByUsername(const std::string& username);

        // Поиск пользователя по ID
        std::optional<UserRecord> findById(int64_t id);
    };

} // namespace database
