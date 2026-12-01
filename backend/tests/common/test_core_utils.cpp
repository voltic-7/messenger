#include "config/config.h"
#include "logger/logger.h"
#include "repository/uuid_utils.h"
#include "test_utils.h"

#include <filesystem>
#include <fstream>
#include <string>

namespace {

    struct TempFileGuard {
        std::filesystem::path path;
        ~TempFileGuard() {
            std::error_code ec;
            std::filesystem::remove(path, ec);
        }
    };

} // namespace

int main() {
    std::cout << "Running core utility tests..." << std::endl;

    try {
        runTest("Валидация формата UUID", []() {
            TEST_CHECK(database::isValidUuid("550e8400-e29b-41d4-a716-446655440000") == true);
            TEST_CHECK(database::isValidUuid("550E8400-E29B-41D4-A716-446655440000") == true);

            TEST_CHECK(database::isValidUuid("") == false);
            TEST_CHECK(database::isValidUuid("550e8400-e29b-41d4-a716-44665544000") == false);
            TEST_CHECK(database::isValidUuid("550e8400e29b41d4a716446655440000") == false);
            TEST_CHECK(database::isValidUuid("550e8400-e29b41d4--a716-446655440000") == false);
            TEST_CHECK(database::isValidUuid("550e8400-e29b-41d4-a716-44665544000g") == false);
            TEST_CHECK(database::isValidUuid("1' OR '1'='1") == false);
        });

        runTest("Формирование строки подключения к БД", []() {
            DatabaseConfig db;
            db.host = "127.0.0.1";
            db.port = 5433;
            db.user = "messenger";
            db.password = "secret";
            db.db_name = "chat_db";

            TEST_CHECK(db.get_connection_string() ==
                       "host=127.0.0.1 port=5433 user=messenger password=secret dbname=chat_db");
        });

        runTest("Чтение конфигурации из .env и значения по умолчанию", []() {
            TempFileGuard envFile{
                std::filesystem::temp_directory_path() / "messenger_test_config.env"
            };
            {
                std::ofstream out(envFile.path);
                TEST_CHECK(out.is_open());
                out << "# Комментарий\n"
                    << "APP_ENV = testing\n"
                    << "LOG_LEVEL=\"WARN\"\n"
                    << "SERVER_PORT=9090\n"
                    << "DB_HOST='10.0.0.5'\n"
                    << "POSTGRES_DB=test_messenger\n";
            }

            const AppConfig& cfg = InitConfig(envFile.path.string());
            TEST_CHECK(cfg.app_env == "testing");
            TEST_CHECK(cfg.log_level == "WARN");
            TEST_CHECK(cfg.server.port == 9090);
            TEST_CHECK(cfg.db.host == "10.0.0.5");
            TEST_CHECK(cfg.db.db_name == "test_messenger");
            TEST_CHECK(cfg.db.port == 5432);
        });

        runTest("Разбор уровней логирования", []() {
            TEST_CHECK(Logger::parse_level("DEBUG") == LogLevel::DEBUG);
            TEST_CHECK(Logger::parse_level("debug") == LogLevel::DEBUG);
            TEST_CHECK(Logger::parse_level("INFO") == LogLevel::INFO);
            TEST_CHECK(Logger::parse_level("warn") == LogLevel::WARN);
            TEST_CHECK(Logger::parse_level("WARNING") == LogLevel::WARN);
            TEST_CHECK(Logger::parse_level("error") == LogLevel::ERROR);
            TEST_CHECK(Logger::parse_level("unknown") == LogLevel::INFO);
        });

        std::cout << "All core utility tests passed." << std::endl;
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "\n[FAIL] " << e.what() << std::endl;
        return 1;
    }
}
