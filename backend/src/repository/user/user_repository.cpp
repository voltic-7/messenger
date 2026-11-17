#include "user_repository.h"
#include <iostream>

namespace database {

UserRepository::UserRepository(ConnectionPool& pool)
    : pool_(std::shared_ptr<ConnectionPool>(&pool, [](ConnectionPool*){})) {}

UserRepository::UserRepository(std::string connStr)
    : pool_(std::make_shared<ConnectionPool>(std::move(connStr), 5)) {}

bool UserRepository::createUser(const std::string& username, const std::string& passwordHash, const std::string& publicKey, const std::string& encryptedPrivateKey, std::string* outUserId) {
    try {
        auto connHandle = pool_->acquire();
        if (!connHandle->is_open()) {
            std::cerr << "Can't open database: " << connHandle->dbname() << std::endl;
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
        std::cerr << "Error creating user: " << e.what() << std::endl;
        return false;
    }
}

std::optional<UserRecord> UserRepository::findByUsername(const std::string& username) {
    try {
        auto connHandle = pool_->acquire();
        pqxx::work W(*connHandle);

        pqxx::result R = W.exec_params(
            "SELECT id::text, username, password_hash, public_key, encrypted_private_key, created_at::text FROM users WHERE username = $1;",
            username
        );

        if (R.empty()) {
            return std::nullopt;
        }

        auto row = R[0];
        UserRecord user;
        user.id = row["id"].as<std::string>();
        user.username = row["username"].as<std::string>();
        user.passwordHash = row["password_hash"].as<std::string>();
        user.publicKey = row["public_key"].is_null() ? "" : row["public_key"].as<std::string>();
        user.encryptedPrivateKey = row["encrypted_private_key"].is_null() ? "" : row["encrypted_private_key"].as<std::string>();
        user.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();

        return user;
    } catch (const std::exception& e) {
        std::cerr << "Error finding user by username: " << e.what() << std::endl;
        return std::nullopt;
    }
}

std::optional<UserRecord> UserRepository::findById(const std::string& id) {
    try {
        auto connHandle = pool_->acquire();
        pqxx::work W(*connHandle);

        pqxx::result R = W.exec_params(
            "SELECT id::text, username, password_hash, public_key, encrypted_private_key, created_at::text FROM users WHERE id::text = $1;",
            id
        );

        if (R.empty()) {
            return std::nullopt;
        }

        auto row = R[0];
        UserRecord user;
        user.id = row["id"].as<std::string>();
        user.username = row["username"].as<std::string>();
        user.passwordHash = row["password_hash"].as<std::string>();
        user.publicKey = row["public_key"].is_null() ? "" : row["public_key"].as<std::string>();
        user.encryptedPrivateKey = row["encrypted_private_key"].is_null() ? "" : row["encrypted_private_key"].as<std::string>();
        user.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();

        return user;
    } catch (const std::exception& e) {
        std::cerr << "Error finding user by id: " << e.what() << std::endl;
        return std::nullopt;
    }
}

std::vector<UserRecord> UserRepository::searchUsers(const std::string& query) {
    std::vector<UserRecord> users;
    try {
        auto connHandle = pool_->acquire();
        pqxx::work W(*connHandle);

        pqxx::result R;
        if (query.empty()) {
            R = W.exec("SELECT id::text, username, password_hash, public_key, encrypted_private_key, created_at::text FROM users ORDER BY created_at DESC LIMIT 50;");
        } else {
            R = W.exec_params(
                "SELECT id::text, username, password_hash, public_key, encrypted_private_key, created_at::text FROM users WHERE username ILIKE $1 ORDER BY username ASC LIMIT 50;",
                "%" + query + "%"
            );
        }

        for (auto row : R) {
            UserRecord u;
            u.id = row["id"].as<std::string>();
            u.username = row["username"].as<std::string>();
            u.passwordHash = row["password_hash"].as<std::string>();
            u.publicKey = row["public_key"].is_null() ? "" : row["public_key"].as<std::string>();
            u.encryptedPrivateKey = row["encrypted_private_key"].is_null() ? "" : row["encrypted_private_key"].as<std::string>();
            u.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();
            users.push_back(u);
        }
    } catch (const std::exception& e) {
        std::cerr << "Error searching users: " << e.what() << std::endl;
    }
    return users;
}

} // namespace database
