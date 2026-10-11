#include <crow.h>
#include <fmt/core.h>
#include <fmt/color.h>
#include <nlohmann/json.hpp>
#include <openssl/sha.h>
#include <openssl/opensslv.h>
#include <pqxx/pqxx>

#include <iomanip>
#include <sstream>
#include <string>

// Вспомогательная функция: вычисление SHA-256 через OpenSSL
std::string compute_sha256(const std::string& input) {
    unsigned char hash[SHA256_DIGEST_LENGTH];
    SHA256(reinterpret_cast<const unsigned char*>(input.data()), input.size(), hash);

    std::stringstream ss;
    for (int i = 0; i < SHA256_DIGEST_LENGTH; ++i) {
        ss << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(hash[i]);
    }
    return ss.str();
}

// Тестирование libpqxx
nlohmann::json test_pqxx() {
    nlohmann::json res;
    res["library"] = "libpqxx";
    res["version"] = PQXX_VERSION;

    try {
        // Проверяем попытку подключения (обработка исключения при отсутствии БД)
        pqxx::connection conn("host=127.0.0.1 port=5432 user=postgres connect_timeout=1");
        res["connection"] = "connected";
        res["status"] = "OK";
    } catch (const std::exception& e) {
        // Ожидаемо, если PostgreSQL еще не запущен: библиотека работает и корректно ловит исключение
        res["connection"] = fmt::format("handled error (DB offline): {}", e.what());
        res["status"] = "OK (driver functional)";
    }
    return res;
}

int main() {
    fmt::print(fg(fmt::color::cyan) | fmt::emphasis::bold,
               "\n========================================\n");
    fmt::print(fg(fmt::color::cyan) | fmt::emphasis::bold,
               "   MESSENGER BACKEND: DEPENDENCY CHECK  \n");
    fmt::print(fg(fmt::color::cyan) | fmt::emphasis::bold,
               "========================================\n\n");

    // 1. Тест {fmt}
    fmt::print(fg(fmt::color::green), "[✓] 1. FMT: библиотека форматирования работает!\n");

    // 2. Тест nlohmann/json
    nlohmann::json test_json;
    test_json["status"] = "success";
    test_json["author"] = "messenger_team";
    test_json["features"] = {"websockets", "e2e_crypto", "chat_history"};
    std::string json_str = test_json.dump();
    auto parsed_json = nlohmann::json::parse(json_str);
    fmt::print(fg(fmt::color::green), "[✓] 2. NLOHMANN-JSON: сериализация и парсинг OK! ({})\n", parsed_json["status"].get<std::string>());

    // 3. Тест OpenSSL
    std::string test_data = "messenger_secret_password";
    std::string sha256_hash = compute_sha256(test_data);
    fmt::print(fg(fmt::color::green), "[✓] 3. OPENSSL: SHA-256 хеш рассчитан успешно!\n");
    fmt::print("       OpenSSL Version: {}\n", OPENSSL_VERSION_TEXT);
    fmt::print("       SHA256('{}') = {}\n", test_data, sha256_hash);

    // 4. Тест libpqxx
    nlohmann::json pqxx_info = test_pqxx();
    fmt::print(fg(fmt::color::green), "[✓] 4. LIBPQXX: версия {} инициализирована!\n", pqxx_info["version"].get<std::string>());
    fmt::print("       Статус драйвера БД: {}\n\n", pqxx_info["status"].get<std::string>());

    // 5. Тест Crow
    fmt::print(fg(fmt::color::yellow) | fmt::emphasis::bold,
               "[i] 5. CROW: Запуск HTTP-сервера на http://localhost:8080 ...\n");

    crow::SimpleApp app;

    // Главный маршрут
    CROW_ROUTE(app, "/")([]() {
        return "Messenger backend server is alive! Open /test to verify all libraries in JSON.";
    });

    // Эндпоинт проверки всех библиотек
    CROW_ROUTE(app, "/test")([]() {
        nlohmann::json result;
        result["timestamp"] = std::time(nullptr);
        result["fmt"] = "OK (v10+)";
        result["nlohmann_json"] = "OK";
        result["openssl"] = {
            {"status", "OK"},
            {"version", OPENSSL_VERSION_TEXT},
            {"sha256_sample", compute_sha256("test_string")}
        };
        result["libpqxx"] = test_pqxx();
        result["crow"] = "OK (handling this request)";

        crow::response resp(result.dump(4));
        resp.add_header("Content-Type", "application/json");
        return resp;
    });

    const uint16_t port = 8080;
    app.port(port).multithreaded().run();

    return 0;
}
