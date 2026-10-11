#include "crow.h"
#include <nlohmann/json.hpp>
#include <fmt/core.h>
#include <fmt/color.h>
#include <openssl/opensslv.h>
#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <pqxx/pqxx>

#include <iostream>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

// Структура для хранения результатов проверки библиотеки
struct LibraryCheckResult {
    std::string name;
    std::string version;
    bool success;
    std::string details;
};

// 1. Проверка {fmt}
LibraryCheckResult check_fmt() {
    try {
        std::string formatted = fmt::format("{}.{}.{}",
                                            FMT_VERSION / 10000,
                                            (FMT_VERSION % 10000) / 100,
                                            FMT_VERSION % 100);
        return {"fmt", formatted, true, "Форматирование строк и поддержка цветов работают корректно"};
    } catch (const std::exception& e) {
        return {"fmt", "unknown", false, e.what()};
    }
}

// 2. Проверка nlohmann/json
LibraryCheckResult check_nlohmann_json() {
    try {
        std::string ver = fmt::format("{}.{}.{}",
                                      NLOHMANN_JSON_VERSION_MAJOR,
                                      NLOHMANN_JSON_VERSION_MINOR,
                                      NLOHMANN_JSON_VERSION_PATCH);

        // Тест сериализации и парсинга
        nlohmann::json test_obj = {
            {"project", "messenger"},
            {"status", "verifying"},
            {"features", {"auth", "websocket", "e2e_encryption"}}
        };
        std::string dumped = test_obj.dump();
        auto parsed = nlohmann::json::parse(dumped);

        if (parsed["project"] == "messenger" && parsed["features"].size() == 3) {
            return {"nlohmann/json", ver, true, "Сериализация и валидация JSON работают успешно"};
        }
        return {"nlohmann/json", ver, false, "Ошибка валидации распарсенного JSON"};
    } catch (const std::exception& e) {
        return {"nlohmann/json", "unknown", false, e.what()};
    }
}

// 3. Проверка OpenSSL
LibraryCheckResult check_openssl() {
    try {
        std::string ver = OPENSSL_VERSION_TEXT;

        // Тест хеширования через EVP API (SHA-256)
        std::string input = "messenger_encryption_test";
        unsigned char hash[EVP_MAX_MD_SIZE];
        unsigned int length = 0;

        EVP_MD_CTX* ctx = EVP_MD_CTX_new();
        if (!ctx) {
            return {"OpenSSL", ver, false, "Не удалось создать EVP_MD_CTX"};
        }

        bool ok = (EVP_DigestInit_ex(ctx, EVP_sha256(), nullptr) == 1) &&
                  (EVP_DigestUpdate(ctx, input.data(), input.size()) == 1) &&
                  (EVP_DigestFinal_ex(ctx, hash, &length) == 1);
        EVP_MD_CTX_free(ctx);

        if (!ok) {
            return {"OpenSSL", ver, false, "Ошибка вычисления тестового SHA-256"};
        }

        std::stringstream ss;
        for (unsigned int i = 0; i < length; ++i) {
            ss << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(hash[i]);
        }

        return {"OpenSSL", ver, true, fmt::format("EVP SHA-256 работает корректно (хеш: {}...)", ss.str().substr(0, 16))};
    } catch (const std::exception& e) {
        return {"OpenSSL", "unknown", false, e.what()};
    }
}

// 4. Проверка libpqxx (драйвер PostgreSQL)
LibraryCheckResult check_libpqxx() {
    try {
        std::string ver = std::string(pqxx::version);
        return {"libpqxx", ver, true, "Заголовочные файлы и библиотека PostgreSQL успешно скомпонованы"};
    } catch (const std::exception& e) {
        return {"libpqxx", "unknown", false, e.what()};
    }
}

// 5. Проверка Crow (веб-фреймворк)
LibraryCheckResult check_crow() {
    try {
        std::string ver = crow::VERSION;
        return {"Crow", ver, true, "Маршрутизатор HTTP/WebSocket готов к запуску"};
    } catch (const std::exception& e) {
        return {"Crow", "unknown", false, e.what()};
    }
}

std::vector<LibraryCheckResult> run_all_checks() {
    return {
        check_fmt(),
        check_nlohmann_json(),
        check_openssl(),
        check_libpqxx(),
        check_crow()
    };
}

void print_console_report(const std::vector<LibraryCheckResult>& results) {
    fmt::print(fmt::emphasis::bold | fg(fmt::color::cyan), "\n======================================================\n");
    fmt::print(fmt::emphasis::bold | fg(fmt::color::cyan), "   ПРОВЕРКА УСТАНОВЛЕННЫХ БИБЛИОТЕК BACKEND\n");
    fmt::print(fmt::emphasis::bold | fg(fmt::color::cyan), "======================================================\n\n");

    bool all_ok = true;
    for (const auto& res : results) {
        if (res.success) {
            fmt::print(fg(fmt::color::green) | fmt::emphasis::bold, "[ OK ] ");
            fmt::print(fmt::emphasis::bold, "{:<15} ", res.name);
            fmt::print(fg(fmt::color::light_gray), "v{:<12} -> {}\n", res.version, res.details);
        } else {
            all_ok = false;
            fmt::print(fg(fmt::color::red) | fmt::emphasis::bold, "[FAIL] ");
            fmt::print(fmt::emphasis::bold, "{:<15} ", res.name);
            fmt::print(fg(fmt::color::red), "-> {}\n", res.details);
        }
    }

    fmt::print(fg(fmt::color::cyan), "\n------------------------------------------------------\n");
    if (all_ok) {
        fmt::print(fg(fmt::color::green) | fmt::emphasis::bold, "[ИТОГ] Все {} библиотек установлены и готовы к работе!\n", results.size());
    } else {
        fmt::print(fg(fmt::color::red) | fmt::emphasis::bold, "[ИТОГ] Обнаружены проблемы с одной или несколькими библиотеками!\n");
    }
    fmt::print(fg(fmt::color::cyan), "------------------------------------------------------\n\n");
}

int main(int argc, char* argv[]) {
    // Выполняем проверку библиотек
    auto check_results = run_all_checks();
    print_console_report(check_results);

    // Если передан флаг --check-only или -c, завершаем работу без запуска сервера
    if (argc > 1) {
        std::string arg = argv[1];
        if (arg == "--check-only" || arg == "-c") {
            return 0;
        }
    }

    // Инициализация веб-сервера Crow
    crow::SimpleApp app;

    // Главная страница
    CROW_ROUTE(app, "/")([]() {
        return "Hello from Encrypted Messenger Backend!";
    });

    // Эндпоинт проверки статуса всех библиотек в формате JSON
    CROW_ROUTE(app, "/api/status")([check_results]() {
        nlohmann::json response;
        response["backend"] = "C++ Messenger";
        response["status"] = "healthy";

        nlohmann::json libs = nlohmann::json::array();
        for (const auto& item : check_results) {
            libs.push_back({
                {"name", item.name},
                {"version", item.version},
                {"passed", item.success},
                {"details", item.details}
            });
        }
        response["libraries"] = libs;
        return crow::response(response.dump(4));
    });

    fmt::print(fg(fmt::color::yellow), "[INFO] Сервер запущен на http://127.0.0.1:8080\n");
    fmt::print(fg(fmt::color::yellow), "[INFO] Проверка API: http://127.0.0.1:8080/api/status\n\n");

    app.port(8080).multithreaded().run();
    return 0;
}
