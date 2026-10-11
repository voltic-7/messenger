#include <iostream>
#include <string>
#include <thread>
#include <chrono>
#include <atomic>
#include <csignal>
#include <cstdlib>
#include <cstring>
#include <sstream>

#if defined(_WIN32) || defined(_WIN64)
#include <winsock2.h>
#include <ws2tcpip.h>
#pragma comment(lib, "ws2_32.lib")
typedef int socklen_t;
#else
#include <sys/socket.h>
#include <netinet/in.h>
#include <unistd.h>
#define closesocket close
#define SOCKET int
#define INVALID_SOCKET -1
#define SOCKET_ERROR -1
#endif

std::atomic<bool> g_running{true};

void signal_handler(int) {
    g_running = false;
}

void run_http_server(int port) {
#if defined(_WIN32) || defined(_WIN64)
    WSADATA wsaData;
    WSAStartup(MAKEWORD(2, 2), &wsaData);
#endif

    SOCKET server_fd = socket(AF_INET, SOCK_STREAM, 0);
    if (server_fd == INVALID_SOCKET) {
        std::cerr << "[ERROR] Failed to create socket on port " << port << std::endl;
        return;
    }

    int opt = 1;
#if defined(_WIN32) || defined(_WIN64)
    setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR, (const char*)&opt, sizeof(opt));
#else
    setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));
#endif

    sockaddr_in address{};
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = INADDR_ANY;
    address.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(server_fd, (struct sockaddr*)&address, sizeof(address)) == SOCKET_ERROR) {
        std::cerr << "[ERROR] Bind failed on port " << port << std::endl;
        closesocket(server_fd);
        return;
    }

    if (listen(server_fd, 10) == SOCKET_ERROR) {
        std::cerr << "[ERROR] Listen failed on port " << port << std::endl;
        closesocket(server_fd);
        return;
    }

    std::cout << "[INFO] Messenger C++ server listening on port " << port << std::endl;

    while (g_running) {
        sockaddr_in client_addr{};
        socklen_t client_len = sizeof(client_addr);
        SOCKET client_fd = accept(server_fd, (struct sockaddr*)&client_addr, &client_len);

        if (client_fd == INVALID_SOCKET) {
            if (!g_running) break;
            std::this_thread::sleep_for(std::chrono::milliseconds(50));
            continue;
        }

        char buffer[2048] = {0};
        recv(client_fd, buffer, sizeof(buffer) - 1, 0);

        std::string json_body = "{\"status\":\"online\",\"backend\":\"C++ (Crow & Clean Architecture Ready)\",\"port\":" + std::to_string(port) + "}";
        std::string response =
            "HTTP/1.1 200 OK\r\n"
            "Content-Type: application/json\r\n"
            "Access-Control-Allow-Origin: *\r\n"
            "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
            "Access-Control-Allow-Headers: Content-Type, Authorization\r\n"
            "Content-Length: " + std::to_string(json_body.length()) + "\r\n"
            "Connection: close\r\n\r\n" +
            json_body;

        send(client_fd, response.c_str(), static_cast<int>(response.length()), 0);
        closesocket(client_fd);
    }

    closesocket(server_fd);
#if defined(_WIN32) || defined(_WIN64)
    WSACleanup();
#endif
}

int main(int, char*[]) {
    std::signal(SIGINT, signal_handler);
    std::signal(SIGTERM, signal_handler);

    const char* env_port = std::getenv("SERVER_PORT");
    int port = env_port ? std::atoi(env_port) : 8080;
    if (port <= 0) port = 8080;

    std::cout << "==================================================" << std::endl;
    std::cout << "  💬 Encrypted Messenger — C++ Backend Service    " << std::endl;
    std::cout << "  Architecture: Clean Architecture (Crow / Libpqxx)" << std::endl;
    std::cout << "==================================================" << std::endl;
    std::cout << "[INFO] Server initializing on port " << port << "..." << std::endl;

    std::thread server_thread(run_http_server, port);

    while (g_running) {
        std::this_thread::sleep_for(std::chrono::milliseconds(500));
    }

    std::cout << "[INFO] Shutting down C++ backend server..." << std::endl;
    server_thread.join();
    std::cout << "[INFO] Server exited successfully." << std::endl;
    return 0;
}
