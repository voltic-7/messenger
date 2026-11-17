#pragma once

#include <string>
#include <memory>
#include <queue>
#include <mutex>
#include <condition_variable>
#include <pqxx/pqxx>

namespace database {

    class ConnectionPool {
    public:
        class ConnectionHandle {
        public:
            ConnectionHandle(ConnectionPool& pool, std::unique_ptr<pqxx::connection> conn);
            ~ConnectionHandle();

            ConnectionHandle(const ConnectionHandle&) = delete;
            ConnectionHandle& operator=(const ConnectionHandle&) = delete;

            ConnectionHandle(ConnectionHandle&& other) noexcept;
            ConnectionHandle& operator=(ConnectionHandle&& other) noexcept;

            pqxx::connection& get();
            pqxx::connection* operator->();
            pqxx::connection& operator*();

        private:
            ConnectionPool* pool_{nullptr};
            std::unique_ptr<pqxx::connection> conn_;
        };

        explicit ConnectionPool(std::string connStr, size_t poolSize = 10);
        ~ConnectionPool();

        ConnectionPool(const ConnectionPool&) = delete;
        ConnectionPool& operator=(const ConnectionPool&) = delete;

        ConnectionHandle acquire();
        void release(std::unique_ptr<pqxx::connection> conn);

        const std::string& getConnectionString() const { return connStr_; }

    private:
        std::string connStr_;
        size_t poolSize_;
        size_t totalCreated_{0};
        std::queue<std::unique_ptr<pqxx::connection>> pool_;
        mutable std::mutex mutex_;
        std::condition_variable cv_;
        bool stopped_{false};
    };

} // namespace database
