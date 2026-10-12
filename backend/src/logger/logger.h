#pragma once
    
    #include <fmt/core.h>
    
    #include <chrono>
    #include <fstream>
    #include <memory>
    #include <mutex>
    #include <string>
    #include <string_view>
    #include <utility>
    
    enum class LogLevel {
        DEBUG = 0,
        INFO = 1,
        WARN = 2,
        ERROR = 3
    };
    
    class Logger {
    public:
        // Функция инициализации логгера
        static void init(LogLevel level = LogLevel::INFO, const std::string& log_file_path = "");
        static void init(const std::string& level_str, const std::string& log_file_path = "");
    
        static void set_level(LogLevel level);
        static LogLevel get_level();
        static LogLevel parse_level(std::string_view level_str);
    
        template <typename... Args>
        static void log(LogLevel level, fmt::format_string<Args...> fmt_str, Args&&... args) {
            if (level < current_level_) {
                return;
            }
            std::string message = fmt::format(fmt_str, std::forward<Args>(args)...);
            write_log(level, message);
        }
    
        template <typename... Args>
        static void debug(fmt::format_string<Args...> fmt_str, Args&&... args) {
            log(LogLevel::DEBUG, fmt_str, std::forward<Args>(args)...);
        }
    
        template <typename... Args>
        static void info(fmt::format_string<Args...> fmt_str, Args&&... args) {
            log(LogLevel::INFO, fmt_str, std::forward<Args>(args)...);
        }
    
        template <typename... Args>
        static void warn(fmt::format_string<Args...> fmt_str, Args&&... args) {
            log(LogLevel::WARN, fmt_str, std::forward<Args>(args)...);
        }
    
        template <typename... Args>
        static void error(fmt::format_string<Args...> fmt_str, Args&&... args) {
            log(LogLevel::ERROR, fmt_str, std::forward<Args>(args)...);
        }
    
    private:
        static void write_log(LogLevel level, const std::string& message);
    
        inline static LogLevel current_level_{LogLevel::INFO};
        inline static std::mutex mutex_{};
        inline static std::unique_ptr<std::ofstream> file_stream_{nullptr};
    };
    
    // Функция инициализации логгера для прямого вызова
    inline void init_logger(LogLevel level = LogLevel::INFO, const std::string& log_file_path = "") {
        Logger::init(level, log_file_path);
    }
    
    inline void init_logger(const std::string& level_str, const std::string& log_file_path = "") {
        Logger::init(level_str, log_file_path);
    }
    
    // Простая функция инициализации логгера для процесса разработки (включает подробный DEBUG режим)
    inline void init_dev_logger() {
        Logger::init(LogLevel::DEBUG);
        Logger::info("Логгер инициализирован в режиме разработки [DEBUG]");
    }
    
    // Удобные макросы для логирования
    #define LOG_DEBUG(...) Logger::debug(__VA_ARGS__)
    #define LOG_INFO(...)  Logger::info(__VA_ARGS__)
    #define LOG_WARN(...)  Logger::warn(__VA_ARGS__)
    #define LOG_ERROR(...) Logger::error(__VA_ARGS__)