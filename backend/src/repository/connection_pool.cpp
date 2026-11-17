#include "connection_pool.h"
#include "logger/logger.h"
#include <chrono>
#include <stdexcept>

namespace database {

    ConnectionPool::ConnectionHandle::ConnectionHandle(ConnectionPool& pool, std::unique_ptr<pqxx::connection> conn)
        : pool_(&pool), conn_(std::move(conn)) {}

    ConnectionPool::ConnectionHandle::~ConnectionHandle() {
        if (pool_ && conn_) {
            pool_->release(std::move(conn_));
        }
    }

    ConnectionPool::ConnectionHandle::ConnectionHandle(ConnectionHandle&& other) noexcept
        : pool_(other.pool_), conn_(std::move(other.conn_)) {
        other.pool_ = nullptr;
    }

    ConnectionPool::ConnectionHandle& ConnectionPool::ConnectionHandle::operator=(ConnectionHandle&& other) noexcept {
        if (this != &other) {
            if (pool_ && conn_) {
                pool_->release(std::move(conn_));
            }
            pool_ = other.pool_;
            conn_ = std::move(other.conn_);
            other.pool_ = nullptr;
        }
        return *this;
    }

    pqxx::connection& ConnectionPool::ConnectionHandle::get() {
        return *conn_;
    }

    pqxx::connection* ConnectionPool::ConnectionHandle::operator->() {
        return conn_.get();
    }

    pqxx::connection& ConnectionPool::ConnectionHandle::operator*() {
        return *conn_;
    }

    ConnectionPool::ConnectionPool(std::string connStr, size_t poolSize)
        : connStr_(std::move(connStr)), poolSize_(poolSize == 0 ? 1 : poolSize) {
        LOG_INFO("[DB] Инициализация пула соединений PostgreSQL (размер: {})...", poolSize_);
        for (size_t i = 0; i < poolSize_; ++i) {
            try {
                auto conn = std::make_unique<pqxx::connection>(connStr_);
                if (conn->is_open()) {
                    pool_.push(std::move(conn));
                    totalCreated_++;
                }
            } catch (const std::exception& e) {
                LOG_WARN("[DB] Не удалось открыть соединение при инициализации пула: {}", e.what());
                break;
            }
        }
    }

    ConnectionPool::~ConnectionPool() {
        std::lock_guard<std::mutex> lock(mutex_);
        stopped_ = true;
        while (!pool_.empty()) {
            pool_.pop();
        }
        cv_.notify_all();
    }

    ConnectionPool::ConnectionHandle ConnectionPool::acquire() {
        std::unique_lock<std::mutex> lock(mutex_);

        if (!pool_.empty()) {
            auto conn = std::move(pool_.front());
            pool_.pop();
            if (conn && conn->is_open()) {
                return ConnectionHandle(*this, std::move(conn));
            }
            try {
                conn = std::make_unique<pqxx::connection>(connStr_);
                return ConnectionHandle(*this, std::move(conn));
            } catch (...) {
                if (totalCreated_ > 0) totalCreated_--;
            }
        }

        if (totalCreated_ < poolSize_) {
            try {
                auto conn = std::make_unique<pqxx::connection>(connStr_);
                totalCreated_++;
                return ConnectionHandle(*this, std::move(conn));
            } catch (const std::exception& e) {
                LOG_ERROR("[DB] Ошибка создания нового подключения в пуле: {}", e.what());
                throw;
            }
        }

        bool acquired = cv_.wait_for(lock, std::chrono::seconds(10), [this]() {
            return stopped_ || !pool_.empty();
        });

        if (stopped_) {
            throw std::runtime_error("ConnectionPool остановлен");
        }

        if (!acquired || pool_.empty()) {
            throw std::runtime_error("ConnectionPool: превышено время ожидания свободного подключения");
        }

        auto conn = std::move(pool_.front());
        pool_.pop();
        if (!conn || !conn->is_open()) {
            conn = std::make_unique<pqxx::connection>(connStr_);
        }
        return ConnectionHandle(*this, std::move(conn));
    }

    void ConnectionPool::release(std::unique_ptr<pqxx::connection> conn) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (stopped_) return;

        if (conn && conn->is_open()) {
            pool_.push(std::move(conn));
            cv_.notify_one();
        } else {
            if (totalCreated_ > 0) totalCreated_--;
            cv_.notify_one();
        }
    }

} // namespace database
