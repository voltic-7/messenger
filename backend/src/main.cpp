#include <crow.h>
#include <fmt/core.h>
#include <nlohmann/json.hpp>

#include <cstdlib>
#include <string>

int main() {
    // Получаем порт из переменной окружения SERVER_PORT или используем 8080 по умолчанию
    const char* env_port = std::getenv("SERVER_PORT");
    uint16_t port = env_port ? static_cast<uint16_t>(std::stoi(env_port)) : 8080;

    fmt::print("Starting Messenger C++ HTTP Server on port {}...\n", port);

    crow::SimpleApp app;

    // Главный маршрут
    CROW_ROUTE(app, "/")([]() {
        nlohmann::json res;
        res["status"] = "online";
        res["service"] = "messenger-backend";
        res["version"] = "1.0.0";

        crow::response response(res.dump());
        response.add_header("Content-Type", "application/json");
        response.add_header("Access-Control-Allow-Origin", "*");
        return response;
    });

    // Health-check эндпоинт для docker-compose и мониторинга
    CROW_ROUTE(app, "/health")([]() {
        nlohmann::json res;
        res["status"] = "healthy";

        crow::response response(res.dump());
        response.add_header("Content-Type", "application/json");
        response.add_header("Access-Control-Allow-Origin", "*");
        return response;
    });

    // Обработка preflight CORS запросов
    CROW_ROUTE(app, "/<path>")
        .methods(crow::HTTPMethod::OPTIONS)([](const std::string&) {
            crow::response response(204);
            response.add_header("Access-Control-Allow-Origin", "*");
            response.add_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
            response.add_header("Access-Control-Allow-Headers", "*");
            return response;
        });

    app.port(port).multithreaded().run();

    return 0;
}
