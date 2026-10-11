#include "crow.h"
#include <iostream>

int main() {
    crow::SimpleApp app;

    CROW_ROUTE(app, "/")([]() {
        return "Hello from Crow Messenger Backend!";
    });

    CROW_ROUTE(app, "/api/status")([]() {
        crow::json::wvalue res;
        res["status"] = "online";
        res["backend"] = "C++ (Crow + vcpkg)";
        res["port"] = 8080;
        return res;
    });

    std::cout << "[INFO] Messenger Crow server running on http://localhost:8080" << std::endl;
    app.port(8080).multithreaded().run();
    return 0;
}
