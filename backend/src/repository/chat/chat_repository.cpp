#include "chat_repository.h"
#include "logger/logger.h"
#include <pqxx/pqxx>

namespace database {

    ChatRepository::ChatRepository(ConnectionPool& pool)
        : pool_(std::shared_ptr<ConnectionPool>(&pool, [](ConnectionPool*){})) {}

    ChatRepository::ChatRepository(const std::string& connStr)
        : pool_(std::make_shared<ConnectionPool>(connStr, 5)) {}

    std::string ChatRepository::createChat(const std::vector<std::string>& userIds, bool isGroup, const std::string& name) {
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            bool isGroupActual = isGroup || (userIds.size() > 2);

            if (!isGroupActual && userIds.size() == 2) {
                auto existingChatRows = txn.exec_params(
                    "SELECT c.id::text FROM chats c "
                    "JOIN chat_members cm1 ON c.id = cm1.chat_id AND cm1.user_id = $1::uuid "
                    "JOIN chat_members cm2 ON c.id = cm2.chat_id AND cm2.user_id = $2::uuid "
                    "WHERE c.is_group = FALSE LIMIT 1;",
                    userIds[0], userIds[1]
                );
                if (!existingChatRows.empty()) {
                    std::string existingId = existingChatRows[0]["id"].as<std::string>();
                    LOG_INFO("[DB] Найден существующий личный диалог: {}", existingId);
                    return existingId;
                }
            }

            pqxx::result res;
            if (name.empty()) {
                res = txn.exec_params(
                    "INSERT INTO chats (is_group, created_at) VALUES ($1, NOW()) RETURNING id::text;",
                    isGroupActual
                );
            } else {
                res = txn.exec_params(
                    "INSERT INTO chats (is_group, name, created_at) VALUES ($1, $2, NOW()) RETURNING id::text;",
                    isGroupActual, name
                );
            }

            if (res.empty()) {
                return "";
            }

            std::string chatId = res[0]["id"].as<std::string>();

            // Добавляем всех участников в chat_members
            for (const auto& uid : userIds) {
                if (!uid.empty()) {
                    txn.exec_params(
                        "INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES ($1::uuid, $2::uuid, NOW()) ON CONFLICT DO NOTHING;",
                        chatId, uid
                    );
                }
            }

            txn.commit();
            LOG_INFO("[DB] Чат {} успешно создан с {} участниками", chatId, userIds.size());
            return chatId;
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка создания чата в БД: {}", e.what());
            return "";
        }
    }

    void ChatRepository::addMember(const std::string& chatId, const std::string& userId) {
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            txn.exec_params(
                "INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES ($1::uuid, $2::uuid, NOW()) ON CONFLICT DO NOTHING;",
                chatId, userId
            );

            txn.commit();
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка добавления участника {} в чат {}: {}", userId, chatId, e.what());
        }
    }

    void ChatRepository::addMembers(const std::string& chatId, const std::vector<std::string>& userIds) {
        if (userIds.empty()) return;
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            for (const auto& uid : userIds) {
                if (!uid.empty()) {
                    txn.exec_params(
                        "INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES ($1::uuid, $2::uuid, NOW()) ON CONFLICT DO NOTHING;",
                        chatId, uid
                    );
                }
            }

            txn.commit();
            LOG_INFO("[DB] Добавлено {} участников в чат {}", userIds.size(), chatId);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка добавления участников в чат {}: {}", chatId, e.what());
        }
    }

    std::vector<ChatRecord> ChatRepository::getUserChats(const std::string& userId) {
        std::vector<ChatRecord> chats;
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            // Получаем список чатов, в которых состоит пользователь
            std::string chatQuery =
                "SELECT c.id::text, c.is_group, c.name, c.created_at::text "
                "FROM chats c "
                "JOIN chat_members cm ON c.id = cm.chat_id "
                "WHERE cm.user_id::text = $1 "
                "  AND (c.is_group = TRUE OR EXISTS (SELECT 1 FROM messages m WHERE m.chat_id = c.id)) "
                "ORDER BY c.created_at DESC;";

            auto chatRows = txn.exec_params(chatQuery, userId);

            for (auto row : chatRows) {
                ChatRecord chat;
                chat.id = row["id"].as<std::string>();
                chat.isGroup = row["is_group"].as<bool>();
                chat.name = row["name"].is_null() ? "" : row["name"].as<std::string>();
                chat.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();

                // Участники этого чата
                std::string membersQuery =
                    "SELECT u.id::text, u.username, u.public_key "
                    "FROM users u "
                    "JOIN chat_members cm ON u.id = cm.user_id "
                    "WHERE cm.chat_id::text = $1;";

                auto memberRows = txn.exec_params(membersQuery, chat.id);
                for (auto mRow : memberRows) {
                    ChatMemberInfo member;
                    member.userId = mRow["id"].as<std::string>();
                    member.username = mRow["username"].as<std::string>();
                    member.publicKey = mRow["public_key"].is_null() ? "" : mRow["public_key"].as<std::string>();
                    chat.members.push_back(member);
                }

                // Последнее сообщение в чате (если есть)
                std::string lastMsgQuery =
                    "SELECT m.id::text, m.sender_id::text, COALESCE(u.username, '') AS username, "
                    "       m.content, m.created_at::text, COALESCE(m.is_read, FALSE) AS is_read "
                    "FROM messages m "
                    "LEFT JOIN users u ON m.sender_id = u.id "
                    "WHERE m.chat_id::text = $1 ORDER BY m.created_at DESC LIMIT 1;";
                auto lastMsgRows = txn.exec_params(lastMsgQuery, chat.id);
                if (!lastMsgRows.empty()) {
                    chat.lastMessageId = lastMsgRows[0]["id"].as<std::string>();
                    chat.lastMessageSenderId = lastMsgRows[0]["sender_id"].is_null() ? "" : lastMsgRows[0]["sender_id"].as<std::string>();
                    chat.lastMessageSenderUsername = lastMsgRows[0]["username"].is_null() ? "" : lastMsgRows[0]["username"].as<std::string>();
                    chat.lastMessageContent = lastMsgRows[0]["content"].is_null() ? "" : lastMsgRows[0]["content"].as<std::string>();
                    chat.lastMessageCreatedAt = lastMsgRows[0]["created_at"].is_null() ? "" : lastMsgRows[0]["created_at"].as<std::string>();
                    chat.lastMessageIsRead = lastMsgRows[0]["is_read"].as<bool>();
                }

                chats.push_back(chat);
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка получения чатов пользователя {}: {}", userId, e.what());
        }
        return chats;
    }

    bool ChatRepository::isMember(const std::string& chatId, const std::string& userId) {
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            auto res = txn.exec_params(
                "SELECT 1 FROM chat_members WHERE chat_id::text = $1 AND user_id::text = $2;",
                chatId, userId
            );
            return !res.empty();
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка проверки участника чата: {}", e.what());
            return false;
        }
    }

    bool ChatRepository::isGroup(const std::string& chatId) {
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            auto res = txn.exec_params(
                "SELECT is_group FROM chats WHERE id::text = $1;",
                chatId
            );
            if (res.empty()) return false;
            return res[0]["is_group"].as<bool>(false);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка проверки типа чата {}: {}", chatId, e.what());
            return false;
        }
    }

    bool ChatRepository::chatExists(const std::string& chatId) {
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            auto res = txn.exec_params(
                "SELECT 1 FROM chats WHERE id::text = $1;",
                chatId
            );
            return !res.empty();
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка проверки существования чата: {}", e.what());
            return false;
        }
    }

    std::vector<std::string> ChatRepository::getChatMemberIds(const std::string& chatId) {
        std::vector<std::string> memberIds;
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            auto rows = txn.exec_params(
                "SELECT user_id::text FROM chat_members WHERE chat_id::text = $1;",
                chatId
            );

            for (auto r : rows) {
                memberIds.push_back(r["user_id"].as<std::string>());
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка получения участников чата {}: {}", chatId, e.what());
        }
        return memberIds;
    }

    std::vector<ChatMemberInfo> ChatRepository::getChatMembers(const std::string& chatId) {
        std::vector<ChatMemberInfo> members;
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            auto rows = txn.exec_params(
                "SELECT u.id::text, u.username, u.public_key "
                "FROM users u "
                "JOIN chat_members cm ON u.id = cm.user_id "
                "WHERE cm.chat_id::text = $1 "
                "ORDER BY cm.joined_at ASC;",
                chatId
            );

            for (auto r : rows) {
                ChatMemberInfo member;
                member.userId = r["id"].as<std::string>();
                member.username = r["username"].as<std::string>();
                member.publicKey = r["public_key"].is_null() ? "" : r["public_key"].as<std::string>();
                members.push_back(member);
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Ошибка получения подробного списка участников чата {}: {}", chatId, e.what());
        }
        return members;
    }

} // namespace database
