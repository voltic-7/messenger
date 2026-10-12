    #include "logger/logger.h"
    #include "config/config.h"
    
    #include <crow.h>
    #include <nlohmann/json.hpp>
    
    #include <string>
    
    int main() {
        // 1. Инициализация конфигурации (.env + переменные окружения)
        const auto& config = InitConfig(".env");
    
        // 2. Настройка уровня логирования из конфигурации
        init_logger(config.log_level);
    
        uint16_t port = config.server.port;
        LOG_INFO("Запуск Messenger C++ HTTP Server на порту {} (окружение: {})...", port, config.app_env);
    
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
    
        // WebSocket маршрут для чата в реальном времени (на том же порту)
        CROW_WEBSOCKET_ROUTE(app, "/ws")
            .onopen([&](crow::websocket::connection& conn) {
                LOG_INFO("[WebSocket] Новое подключение: {}", conn.get_remote_ip());
            })
            .onclose([&](crow::websocket::connection& /*conn*/, const std::string& reason, uint16_t status_code) {
                LOG_WARN("[WebSocket] Клиент отключился (код: {}, причина: {})", status_code, reason);
            })
            .onmessage([&](crow::websocket::connection& conn, const std::string& data, bool is_binary) {
                if (!is_binary) {
                    LOG_DEBUG("[WebSocket] Получено сообщение: {}", data);
                    // Эхо-ответ клиенту
                    conn.send_text(data);
                }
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
