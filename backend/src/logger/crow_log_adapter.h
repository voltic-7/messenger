#pragma once

#include "logger.h"
#include <crow.h>
#include <chrono>

namespace logging {

    class CrowLogHandler : public crow::ILogHandler {
    public:
        void log(const std::string& message, crow::LogLevel level) override {
            switch (level) {
                case crow::LogLevel::Debug:
                    LOG_DEBUG("[Crow] {}", message);
                    break;
                case crow::LogLevel::Info:
                    LOG_INFO("[Crow] {}", message);
                    break;
                case crow::LogLevel::Warning:
                    LOG_WARN("[Crow] {}", message);
                    break;
                case crow::LogLevel::Error:
                case crow::LogLevel::Critical:
                    LOG_ERROR("[Crow] {}", message);
                    break;
            }
        }
    };

    struct HttpAccessLogger {
        struct context {
            std::chrono::steady_clock::time_point startTime;
        };

        void before_handle(crow::request& /*req*/, crow::response& /*res*/, context& ctx) {
            ctx.startTime = std::chrono::steady_clock::now();
        }

        void after_handle(crow::request& req, crow::response& res, context& ctx) {
            double ms = std::chrono::duration<double, std::milli>(
                std::chrono::steady_clock::now() - ctx.startTime
            ).count();

            std::string method = crow::method_name(req.method);
            const std::string& path = req.url;

            bool isHealthOrPreflight =
                req.method == crow::HTTPMethod::Options ||
                path == "/health" ||
                path == "/api/health" ||
                path == "/" ||
                path == "/ws";

            if (res.code >= 500) {
                LOG_ERROR("[HTTP] {} {} -> {} ({:.1f}ms)", method, path, res.code, ms);
            } else if (res.code >= 400) {
                LOG_WARN("[HTTP] {} {} -> {} ({:.1f}ms)", method, path, res.code, ms);
            } else if (isHealthOrPreflight) {
                LOG_DEBUG("[HTTP] {} {} -> {} ({:.1f}ms)", method, path, res.code, ms);
            } else {
                LOG_INFO("[HTTP] {} {} -> {} ({:.1f}ms)", method, path, res.code, ms);
            }
        }
    };

} // namespace logging
