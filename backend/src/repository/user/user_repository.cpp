#include "user_repository.h"
#include <iostream>

namespace database {

UserRepository::UserRepository(std::string connStr)
    : connectionString_(std::move(connStr)) {}

bool UserRepository::createUser(const std::string& username, const std::string& passwordHash, const std::string& publicKey) {
    try {
        // 1. Подключаемся к базе данных
        pqxx::connection C(connectionString_);
        if (!C.is_open()) {
            std::cerr << "Can't open database: " << C.dbname() << std::endl;
            return false;
        }

        // 2. Открываем транзакцию
        pqxx::work W(C);

        // 3. Выполняем SQL-запрос на добавление пользователя
        // Используем параметризованный запрос через префикс $1, $2, $3 для защиты от SQL-инъекций
        W.exec_params(
            "INSERT INTO users (username, password_hash, public_key) VALUES ($1, $2, $3);",
            username, passwordHash, publicKey
        );

        // 4. Подтверждаем транзакцию
        W.commit();
        return true;
    } catch (const std::exception& e) {
        std::cerr << "Error creating user: " << e.what() << std::endl;
        return false;
    }
}

std::optional<UserRecord> UserRepository::findByUsername(const std::string& username) {
    try {
        pqxx::connection C(connectionString_);
        pqxx::work W(C);

        // Ищем пользователя по логину
        pqxx::result R = W.exec_params(
            "SELECT id, username, password_hash, public_key FROM users WHERE username = $1;",
            username
        );

        if (R.empty()) {
            return std::nullopt; // Пользователь не найден
        }

        // Достаем первую найденную строчку результата
        auto row = R[0];
        UserRecord user;
        user.id = row["id"].as<int>();
        user.username = row["username"].as<std::string>();
        user.passwordHash = row["password_hash"].as<std::string>();
        user.publicKey = row["public_key"].as<std::string>();

        return user;
    } catch (const std::exception& e) {
        std::cerr << "Error finding user: " << e.what() << std::endl;
        return std::nullopt;
    }
}

std::optional<UserRecord> UserRepository::findById(int64_t id) {
    try {
        pqxx::connection C(connectionString_);
        pqxx::work W(C);

        // Ищем пользователя по ID
        pqxx::result R = W.exec_params(
            "SELECT id, username, password_hash, public_key FROM users WHERE id = $1;",
            id
        );

        if (R.empty()) {
            return std::nullopt; // Пользователь не найден
        }

        auto row = R[0];
        UserRecord user;
        user.id = row["id"].as<int>();
        user.username = row["username"].as<std::string>();
        user.passwordHash = row["password_hash"].as<std::string>();
        user.publicKey = row["public_key"].as<std::string>();

        return user;
    } catch (const std::exception& e) {
        std::cerr << "Error finding user by id: " << e.what() << std::endl;
        return std::nullopt;
    }
}

} // namespace database
