#include "config.h"
#include "logger/logger.h"

#include <cstdlib>
#include <fstream>
#include <unordered_map>

namespace {
    AppConfig g_config;
    bool g_initialized = false;

    std::string trim(const std::string& str) {
        size_t first = str.find_first_not_of(" \t\r\n");
        if (first == std::string::npos) return "";
        size_t last = str.find_last_not_of(" \t\r\n");
        return str.substr(first, (last - first + 1));
    }

    std::unordered_map<std::string, std::string> load_env_file(const std::string& file_path) {
        std::unordered_map<std::string, std::string> env_vars;
        std::ifstream file(file_path);
        if (!file.is_open()) {
            // Check one directory up (e.g. running from backend/ or build/)
            file.open("../" + file_path);
        }

        if (!file.is_open()) {
            if (std::getenv("DB_HOST") != nullptr || std::getenv("APP_ENV") != nullptr) {
                LOG_INFO("[Config] .env file not found, using provided environment variables");
            } else {
                LOG_WARN("[Config] .env file not found at path '{}', using system environment variables", file_path);
            }
            return env_vars;
        }

        LOG_INFO("[Config] Reading configuration from .env file: {}", file_path);
        std::string line;
        while (std::getline(file, line)) {
            line = trim(line);
            if (line.empty() || line[0] == '#') {
                continue;
            }

            size_t delimiter_pos = line.find('=');
            if (delimiter_pos == std::string::npos) {
                continue;
            }

            std::string key = trim(line.substr(0, delimiter_pos));
            std::string value = trim(line.substr(delimiter_pos + 1));

            // Strip surrounding quotes if present
            if (value.size() >= 2 &&
                ((value.front() == '"' && value.back() == '"') ||
                 (value.front() == '\'' && value.back() == '\''))) {
                value = value.substr(1, value.size() - 2);
            }

            if (!key.empty()) {
                env_vars[key] = value;
            }
        }

        return env_vars;
    }

    std::string get_env_or_default(
        const std::unordered_map<std::string, std::string>& env_file,
        const std::string& key,
        const std::string& default_value
    ) {
        const char* sys_env = std::getenv(key.c_str());
        if (sys_env && sys_env[0] != '\0') {
            return std::string(sys_env);
        }

        auto it = env_file.find(key);
        if (it != env_file.end() && !it->second.empty()) {
            return it->second;
        }

        return default_value;
    }
}

std::string DatabaseConfig::get_connection_string() const {
    return fmt::format("host={} port={} user={} password={} dbname={}",
                       host, port, user, password, db_name);
}

AppConfig& InitConfig(const std::string& env_file_path) {
    auto env_file = load_env_file(env_file_path);

    g_config.app_env = get_env_or_default(env_file, "APP_ENV", "development");
    g_config.log_level = get_env_or_default(env_file, "LOG_LEVEL", "DEBUG");
    g_config.log_format = get_env_or_default(env_file, "LOG_FORMAT", "text");

    // Server configuration
    g_config.server.host = get_env_or_default(env_file, "SERVER_HOST", "0.0.0.0");
    g_config.server.port = static_cast<uint16_t>(
        std::stoi(get_env_or_default(env_file, "SERVER_PORT", "8080"))
    );
    g_config.server.ws_port = static_cast<uint16_t>(
        std::stoi(get_env_or_default(env_file, "WS_PORT", "8080"))
    );
    g_config.server.cors_allowed_origins = get_env_or_default(env_file, "CORS_ALLOWED_ORIGINS", "*");

    // Database configuration
    g_config.db.host = get_env_or_default(env_file, "DB_HOST", "localhost");
    g_config.db.port = static_cast<uint16_t>(
        std::stoi(get_env_or_default(env_file, "DB_PORT", "5432"))
    );
    g_config.db.user = get_env_or_default(
        env_file, "POSTGRES_USER", get_env_or_default(env_file, "DB_USER", "postgres")
    );
    g_config.db.password = get_env_or_default(
        env_file, "POSTGRES_PASSWORD", get_env_or_default(env_file, "DB_PASSWORD", "postgres")
    );
    g_config.db.db_name = get_env_or_default(
        env_file, "POSTGRES_DB", get_env_or_default(env_file, "DB_NAME", "postgres")
    );

    // Security & Auth
    g_config.security.jwt_secret = get_env_or_default(
        env_file, "JWT_SECRET", "default_jwt_secret_change_me_in_prod"
    );
    g_config.security.jwt_expires_in = static_cast<uint32_t>(
        std::stoul(get_env_or_default(env_file, "JWT_EXPIRES_IN", "86400"))
    );

    g_initialized = true;

    LOG_INFO("[Config] Configuration loaded successfully: APP_ENV={}, LOG_LEVEL={}, LOG_FORMAT={}, port={}, DB={}:{}/{}",
             g_config.app_env, g_config.log_level, g_config.log_format, g_config.server.port,
             g_config.db.host, g_config.db.port, g_config.db.db_name);

    return g_config;
}

const AppConfig& GetConfig() {
    if (!g_initialized) {
        return InitConfig();
    }
    return g_config;
}
