#pragma once

#include <fmt/core.h>

#include <cstdint>
#include <string>

struct ServerConfig {
    std::string host{"0.0.0.0"};
    uint16_t port{8080};
    uint16_t ws_port{8080};
    std::string cors_allowed_origins{"*"};
};

struct DatabaseConfig {
    std::string host{"db"};
    uint16_t port{5432};
    std::string user{"postgres"};
    std::string password{"postgres"};
    std::string db_name{"postgres"};

    std::string get_connection_string() const;
};

struct SecurityConfig {
    std::string jwt_secret{"default_jwt_secret_change_me_in_prod"};
    uint32_t jwt_expires_in{86400};
};

struct AppConfig {
    std::string app_env{"development"};
    std::string log_level{"DEBUG"};
    ServerConfig server;
    DatabaseConfig db;
    SecurityConfig security;
};

// Функция инициализации и чтения конфигурации (из .env файла и переменных окружения)
AppConfig& InitConfig(const std::string& env_file_path = ".env");

// Получение ссылки на текущую загруженную конфигурацию
const AppConfig& GetConfig();
