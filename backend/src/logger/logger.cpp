#include "logger.h"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <ctime>
#include <iostream>

void Logger::init(LogLevel level, const std::string& log_file_path, LogFormat format) {
    std::lock_guard<std::mutex> lock(mutex_);
    current_level_ = level;
    current_format_ = format;

    if (!log_file_path.empty()) {
        file_stream_ = std::make_unique<std::ofstream>(log_file_path, std::ios::app);
        if (!file_stream_->is_open()) {
            std::cerr << "[Logger] Failed to open log file: " << log_file_path << std::endl;
            file_stream_.reset();
        }
    }
}

void Logger::init(const std::string& level_str, const std::string& log_file_path, const std::string& format_str) {
    init(parse_level(level_str), log_file_path, parse_format(format_str));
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

void Logger::set_format(LogFormat format) {
    std::lock_guard<std::mutex> lock(mutex_);
    current_format_ = format;
}

LogFormat Logger::get_format() {
    std::lock_guard<std::mutex> lock(mutex_);
    return current_format_;
}

LogFormat Logger::parse_format(std::string_view format_str) {
    std::string upper;
    upper.reserve(format_str.size());
    for (char c : format_str) {
        upper.push_back(static_cast<char>(std::toupper(static_cast<unsigned char>(c))));
    }

    if (upper == "JSON") {
        return LogFormat::JSON;
    }
    return LogFormat::TEXT;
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
    std::string text_timestamp = fmt::format("{}.{:03d}", time_str, ms.count());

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

    std::string console_line;
    std::string file_line;

    if (current_format_ == LogFormat::JSON) {
        // Extract component if message starts with [Component]
        std::string component = "App";
        std::string msg = message;
        if (!message.empty() && message.front() == '[') {
            size_t close_bracket = message.find(']');
            if (close_bracket != std::string::npos && close_bracket > 1) {
                component = message.substr(1, close_bracket - 1);
                size_t after_bracket = close_bracket + 1;
                while (after_bracket < message.size() && message[after_bracket] == ' ') {
                    after_bracket++;
                }
                msg = message.substr(after_bracket);
            }
        }

        char iso_time[32];
        std::strftime(iso_time, sizeof(iso_time), "%Y-%m-%dT%H:%M:%S", &tm_buf);
        std::string iso_timestamp = fmt::format("{}.{:03d}Z", iso_time, ms.count());

        nlohmann::json j;
        j["timestamp"] = iso_timestamp;
        j["level"] = level_name;
        j["component"] = component;
        j["message"] = msg;

        console_line = j.dump() + "\n";
        file_line = console_line;
    } else {
        console_line = fmt::format(
            "\033[90m[{}]\033[0m {}[{:<5}]\033[0m {}\n",
            text_timestamp, color_code, level_name, message
        );
        file_line = fmt::format("[{}] [{:<5}] {}\n", text_timestamp, level_name, message);
    }

    std::lock_guard<std::mutex> lock(mutex_);

    if (level == LogLevel::ERROR) {
        std::fputs(console_line.c_str(), stderr);
        std::fflush(stderr);
    } else {
        std::fputs(console_line.c_str(), stdout);
        std::fflush(stdout);
    }

    if (file_stream_ && file_stream_->is_open()) {
        *file_stream_ << file_line;
        file_stream_->flush();
    }
}
