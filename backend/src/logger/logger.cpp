#include "logger.h"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <ctime>
#include <iostream>

void Logger::init(LogLevel level, const std::string& log_file_path) {
    std::lock_guard<std::mutex> lock(mutex_);
    current_level_ = level;

    if (!log_file_path.empty()) {
        file_stream_ = std::make_unique<std::ofstream>(log_file_path, std::ios::app);
        if (!file_stream_->is_open()) {
            std::cerr << "[Logger] Не удалось открыть файл логов: " << log_file_path << std::endl;
            file_stream_.reset();
        }
    }
}

void Logger::init(const std::string& level_str, const std::string& log_file_path) {
    init(parse_level(level_str), log_file_path);
}

void Logger::set_level(LogLevel level) {
    std::lock_guard<std::mutex> lock(mutex_);
    current_level_ = level;
}

LogLevel Logger::get_level() {
    std::lock_guard<std::mutex> lock(mutex_);
    return current_level_;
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
    const char* color_code = "\033[32m"; // green

    switch (level) {
        case LogLevel::DEBUG:
            level_name = "DEBUG";
            color_code = "\033[36m"; // cyan
            break;
        case LogLevel::INFO:
            level_name = "INFO";
            color_code = "\033[32m"; // green
            break;
        case LogLevel::WARN:
            level_name = "WARN";
            color_code = "\033[33m"; // yellow
            break;
        case LogLevel::ERROR:
            level_name = "ERROR";
            color_code = "\033[31m"; // red
            break;
    }

    std::string console_line = fmt::format(
        "\033[90m[{}]\033[0m {}{:<5}\033[0m: {}\n",
        timestamp, color_code, level_name, message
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
        std::string plain_line = fmt::format("[{}] [{:<5}] {}\n", timestamp, level_name, message);
        *file_stream_ << plain_line;
        file_stream_->flush();
    }
}
