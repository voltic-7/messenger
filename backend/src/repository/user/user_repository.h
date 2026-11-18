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

        // Register new user (stores password hash and public key, optionally returns id)
        bool createUser(const std::string& username, const std::string& passwordHash, const std::string& publicKey, const std::string& encryptedPrivateKey = "", std::string* outUserId = nullptr);

        // Find user by username (used for auth credential verification)
        std::optional<UserRecord> findByUsername(const std::string& username);

        // Find user by UUID
        std::optional<UserRecord> findById(const std::string& id);

        // Search users by username substring (for contacts/search)
        std::vector<UserRecord> searchUsers(const std::string& query);
    };

} // namespace database
