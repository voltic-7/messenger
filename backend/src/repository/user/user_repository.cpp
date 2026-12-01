#include "user_repository.h"
#include "../connection_pool.h"
#include "../uuid_utils.h"
#include "logger/logger.h"

namespace database {

namespace {
    UserRecord mapUserRow(const pqxx::row& row) {
        UserRecord user;
        user.id = row["id"].as<std::string>();
        user.username = row["username"].as<std::string>();
        user.passwordHash = row["password_hash"].as<std::string>();
        user.publicKey = row["public_key"].is_null() ? "" : row["public_key"].as<std::string>();
        user.encryptedPrivateKey = row["encrypted_private_key"].is_null() ? "" : row["encrypted_private_key"].as<std::string>();
        user.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();
        return user;
    }
}

UserRepository::UserRepository(ConnectionPool& pool)
    : pool_(std::shared_ptr<ConnectionPool>(&pool, [](ConnectionPool*){})) {}

bool UserRepository::createUser(const std::string& username, const std::string& passwordHash, const std::string& publicKey, const std::string& encryptedPrivateKey, std::string* outUserId) {
    try {
        auto connHandle = pool_->acquire();
        if (!connHandle->is_open()) {
            LOG_ERROR("[DB] Can't open database: {}", connHandle->dbname());
            return false;
        }

        pqxx::work W(*connHandle);
        pqxx::result R = W.exec_params(
            "INSERT INTO users (username, password_hash, public_key, encrypted_private_key) VALUES ($1, $2, $3, $4) RETURNING id::text;",
            username, passwordHash, publicKey, encryptedPrivateKey
        );
        W.commit();

        if (!R.empty() && outUserId) {
            *outUserId = R[0]["id"].as<std::string>();
        }
        return true;
    } catch (const std::exception& e) {
        LOG_ERROR("[DB] Error creating user: {}", e.what());
        return false;
    }
}

std::optional<UserRecord> UserRepository::findByUsername(const std::string& username) {
    try {
        auto connHandle = pool_->acquire();
        pqxx::nontransaction N(*connHandle);

        pqxx::result R = N.exec_params(
            "SELECT id::text, username, password_hash, public_key, encrypted_private_key, "
            "       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at "
            "FROM users WHERE username = $1;",
            username
        );

        if (R.empty()) {
            return std::nullopt;
        }
        return mapUserRow(R[0]);
    } catch (const std::exception& e) {
        LOG_ERROR("[DB] Error finding user by username: {}", e.what());
        return std::nullopt;
    }
}

std::optional<UserRecord> UserRepository::findById(const std::string& id) {
    if (!isValidUuid(id)) {
        return std::nullopt;
    }
    try {
        auto connHandle = pool_->acquire();
        pqxx::nontransaction N(*connHandle);

        pqxx::result R = N.exec_params(
            "SELECT id::text, username, password_hash, public_key, encrypted_private_key, "
            "       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at "
            "FROM users WHERE id = $1::uuid;",
            id
        );

        if (R.empty()) {
            return std::nullopt;
        }
        return mapUserRow(R[0]);
    } catch (const std::exception& e) {
        LOG_ERROR("[DB] Error finding user by id: {}", e.what());
        return std::nullopt;
    }
}

std::vector<UserRecord> UserRepository::searchUsers(const std::string& query) {
    std::vector<UserRecord> users;
    try {
        auto connHandle = pool_->acquire();
        pqxx::nontransaction N(*connHandle);

        pqxx::result R;
        if (query.empty()) {
            R = N.exec(
                "SELECT id::text, username, password_hash, public_key, encrypted_private_key, "
                "       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at "
                "FROM users ORDER BY created_at DESC LIMIT 50;"
            );
        } else {
            R = N.exec_params(
                "SELECT id::text, username, password_hash, public_key, encrypted_private_key, "
                "       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at "
                "FROM users WHERE username ILIKE $1 ORDER BY username ASC LIMIT 50;",
                "%" + query + "%"
            );
        }

        users.reserve(R.size());
        for (const auto& row : R) {
            users.push_back(mapUserRow(row));
        }
    } catch (const std::exception& e) {
        LOG_ERROR("[DB] Error searching users: {}", e.what());
    }
    return users;
}

} // namespace database
