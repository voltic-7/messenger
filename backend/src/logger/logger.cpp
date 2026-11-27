#include "logger.h"

#include <cctype>
#include <chrono>
#include <cstdio>
#include <ctime>
#include <iostream>

namespace {
    const char* getComponentColor(std::string_view component) {
        if (component == "DB") return "\033[35m";       // magenta
        if (component == "HTTP") return "\033[36m";     // cyan
        if (component == "WS") return "\033[96m";       // bright cyan
        if (component == "Auth") return "\033[94m";     // bright blue
        if (component == "Chat") return "\033[34m";     // blue
        if (component == "Config" || component == "Server") return "\033[92m"; // bright green
        if (component == "Crow") return "\033[90m";     // gray
        return "\033[37m";
    }

    void extractComponent(const std::string& message, std::string& outComponent, std::string& outBody) {
        if (!message.empty() && message.front() == '[') {
            size_t closeBracket = message.find(']');
            if (closeBracket != std::string::npos && closeBracket > 1) {
                outComponent = message.substr(1, closeBracket - 1);
                size_t after = closeBracket + 1;
                while (after < message.size() && message[after] == ' ') {
                    after++;
                }
                outBody = message.substr(after);
                return;
            }
        }
        outComponent = "App";
        outBody = message;
    }
}

void Logger::init(LogLevel level, const std::string& log_file_path) {
    std::lock_guard<std::mutex> lock(mutex_);
    current_level_.store(level, std::memory_order_relaxed);

    if (!log_file_path.empty()) {
        file_stream_ = std::make_unique<std::ofstream>(log_file_path, std::ios::app);
        if (!file_stream_->is_open()) {
            std::cerr << "[Logger] Failed to open log file: " << log_file_path << std::endl;
            file_stream_.reset();
        }
    }
}

void Logger::init(const std::string& level_str, const std::string& log_file_path) {
    init(parse_level(level_str), log_file_path);
}

LogLevel Logger::parse_level(std::string_view level_str) {
    std::string upper;
    upper.reserve(level_str.size());
    for (char c : level_str) {
        upper.push_back(static_cast<char>(std::toupper(static_cast<unsigned char>(c))));
    }

    if (upper == "DEBUG") return LogLevel::DEBUG;
    if (upper == "WARN" || upper == "WARNING") return LogLevel::WARN;
    if (upper == "ERROR") return LogLevel::ERROR;
    return LogLevel::INFO;
}

void Logger::write_log(LogLevel level, const std::string& message) {
    auto now = std::chrono::system_clock::now();
    auto now_time_t = std::chrono::system_clock::to_time_t(now);
    auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(now.time_since_epoch()) % 1000;

    std::tm tm_buf{};
#if defined(_WIN32)
    localtime_s(&tm_buf, &now_time_t);
#else
    localtime_r(&now_time_t, &tm_buf);
#endif

    char time_str[32];
    std::strftime(time_str, sizeof(time_str), "%Y-%m-%d %H:%M:%S", &tm_buf);
    std::string timestamp = fmt::format("{}.{:03d}", time_str, ms.count());

    const char* level_name = "INFO";
    const char* level_color = "\033[32m";

    switch (level) {
        case LogLevel::DEBUG:
            level_name = "DEBUG";
            level_color = "\033[36m";
            break;
        case LogLevel::INFO:
            level_name = "INFO";
            level_color = "\033[32m";
            break;
        case LogLevel::WARN:
            level_name = "WARN";
            level_color = "\033[33m";
            break;
        case LogLevel::ERROR:
            level_name = "ERROR";
            level_color = "\033[31m";
            break;
    }

    std::string component;
    std::string body;
    extractComponent(message, component, body);
    std::string badge = "[" + component + "]";
    const char* comp_color = getComponentColor(component);

    std::string console_line = fmt::format(
        "\033[90m{}\033[0m  {}{:<5}\033[0m  {}{:<8}\033[0m  {}\n",
        timestamp, level_color, level_name, comp_color, badge, body
    );

    std::lock_guard<std::mutex> lock(mutex_);

    if (level == LogLevel::ERROR) {
        std::fputs(console_line.c_str(), stderr);
        std::fflush(stderr);
    } else {
        std::fputs(console_line.c_str(), stdout);
        std::fflush(stdout);
    }

    if (file_stream_ && file_stream_->is_open()) {
        std::string file_line = fmt::format("{}  {:<5}  {:<8}  {}\n", timestamp, level_name, badge, body);
        *file_stream_ << file_line;
        file_stream_->flush();
    }
}
