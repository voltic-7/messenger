#include "chat_repository.h"
#include "../uuid_utils.h"
#include "logger/logger.h"
#include <pqxx/pqxx>
#include <unordered_map>
#include <unordered_set>

namespace database {

    ChatRepository::ChatRepository(ConnectionPool& pool)
        : pool_(std::shared_ptr<ConnectionPool>(&pool, [](ConnectionPool*){})) {}

    std::string ChatRepository::createChat(const std::vector<std::string>& userIds, bool isGroup, const std::string& name) {
        std::vector<std::string> uniqueIds;
        std::unordered_set<std::string> seen;
        for (const auto& uid : userIds) {
            if (isValidUuid(uid) && seen.insert(uid).second) {
                uniqueIds.push_back(uid);
            }
        }
        if (uniqueIds.empty()) {
            return "";
        }

        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            bool isGroupActual = isGroup || (uniqueIds.size() > 2);

            if (!isGroupActual && uniqueIds.size() == 2) {
                auto existingChatRows = txn.exec_params(
                    "SELECT c.id::text FROM chats c "
                    "JOIN chat_members cm1 ON c.id = cm1.chat_id AND cm1.user_id = $1::uuid "
                    "JOIN chat_members cm2 ON c.id = cm2.chat_id AND cm2.user_id = $2::uuid "
                    "WHERE c.is_group = FALSE AND cm1.user_id != cm2.user_id LIMIT 1;",
                    uniqueIds[0], uniqueIds[1]
                );
                if (!existingChatRows.empty()) {
                    std::string existingId = existingChatRows[0]["id"].as<std::string>();
                    LOG_INFO("[DB] Found existing direct chat: {}", existingId);
                    return existingId;
                }
            } else if (!isGroupActual && uniqueIds.size() == 1) {
                auto existingSelfRows = txn.exec_params(
                    "SELECT c.id::text FROM chats c "
                    "JOIN chat_members cm ON c.id = cm.chat_id AND cm.user_id = $1::uuid "
                    "WHERE c.is_group = FALSE "
                    "  AND (SELECT COUNT(*) FROM chat_members cm_all WHERE cm_all.chat_id = c.id) = 1 "
                    "LIMIT 1;",
                    uniqueIds[0]
                );
                if (!existingSelfRows.empty()) {
                    return existingSelfRows[0]["id"].as<std::string>();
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

            for (const auto& uid : uniqueIds) {
                txn.exec_params(
                    "INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES ($1::uuid, $2::uuid, NOW()) ON CONFLICT DO NOTHING;",
                    chatId, uid
                );
            }

            txn.commit();
            LOG_INFO("[DB] Chat {} successfully created with {} members", chatId, uniqueIds.size());
            return chatId;
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to create chat in DB: {}", e.what());
            return "";
        }
    }

    void ChatRepository::addMember(const std::string& chatId, const std::string& userId) {
        if (!isValidUuid(chatId) || !isValidUuid(userId)) {
            return;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            txn.exec_params(
                "INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES ($1::uuid, $2::uuid, NOW()) ON CONFLICT DO NOTHING;",
                chatId, userId
            );

            txn.commit();
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to add member {} to chat {}: {}", userId, chatId, e.what());
        }
    }

    void ChatRepository::addMembers(const std::string& chatId, const std::vector<std::string>& userIds) {
        if (userIds.empty() || !isValidUuid(chatId)) return;
        try {
            auto connHandle = pool_->acquire();
            pqxx::work txn(*connHandle);

            for (const auto& uid : userIds) {
                if (isValidUuid(uid)) {
                    txn.exec_params(
                        "INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES ($1::uuid, $2::uuid, NOW()) ON CONFLICT DO NOTHING;",
                        chatId, uid
                    );
                }
            }

            txn.commit();
            LOG_INFO("[DB] Added {} members to chat {}", userIds.size(), chatId);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to add members to chat {}: {}", chatId, e.what());
        }
    }

    std::vector<ChatRecord> ChatRepository::getUserChats(const std::string& userId) {
        std::vector<ChatRecord> chats;
        if (!isValidUuid(userId)) {
            return chats;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            std::string chatQuery =
                "SELECT c.id::text, c.is_group, c.name, "
                "       to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at, "
                "       lm.id::text AS last_msg_id, lm.sender_id::text AS last_msg_sender_id, "
                "       COALESCE(lmu.username, '') AS last_msg_username, "
                "       lm.content AS last_msg_content, "
                "       to_char(lm.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS last_msg_created_at, "
                "       COALESCE(lm.is_read, FALSE) AS last_msg_is_read, "
                "       COALESCE(unread.cnt, 0) AS unread_count "
                "FROM chats c "
                "JOIN chat_members cm ON c.id = cm.chat_id "
                "LEFT JOIN LATERAL ( "
                "    SELECT m.id, m.sender_id, m.content, m.created_at, m.is_read "
                "    FROM messages m "
                "    WHERE m.chat_id = c.id "
                "    ORDER BY m.created_at DESC, m.id DESC "
                "    LIMIT 1 "
                ") lm ON TRUE "
                "LEFT JOIN users lmu ON lm.sender_id = lmu.id "
                "LEFT JOIN LATERAL ( "
                "    SELECT COUNT(*)::int AS cnt "
                "    FROM messages um "
                "    WHERE um.chat_id = c.id "
                "      AND (um.sender_id != $1::uuid OR um.sender_id IS NULL) "
                "      AND um.is_read = FALSE "
                ") unread ON TRUE "
                "WHERE cm.user_id = $1::uuid "
                "  AND (c.is_group = TRUE OR lm.id IS NOT NULL) "
                "ORDER BY COALESCE(lm.created_at, c.created_at) DESC;";

            auto chatRows = txn.exec_params(chatQuery, userId);
            std::unordered_map<std::string, size_t> chatIdToIndex;

            for (const auto& row : chatRows) {
                ChatRecord chat;
                chat.id = row["id"].as<std::string>();
                chat.isGroup = row["is_group"].as<bool>();
                chat.name = row["name"].is_null() ? "" : row["name"].as<std::string>();
                chat.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();
                chat.unreadCount = row["unread_count"].is_null() ? 0 : row["unread_count"].as<int>();

                if (!row["last_msg_id"].is_null()) {
                    chat.lastMessageId = row["last_msg_id"].as<std::string>();
                    chat.lastMessageSenderId = row["last_msg_sender_id"].is_null() ? "" : row["last_msg_sender_id"].as<std::string>();
                    chat.lastMessageSenderUsername = row["last_msg_username"].is_null() ? "" : row["last_msg_username"].as<std::string>();
                    chat.lastMessageContent = row["last_msg_content"].is_null() ? "" : row["last_msg_content"].as<std::string>();
                    chat.lastMessageCreatedAt = row["last_msg_created_at"].is_null() ? "" : row["last_msg_created_at"].as<std::string>();
                    chat.lastMessageIsRead = row["last_msg_is_read"].as<bool>();
                }

                chatIdToIndex[chat.id] = chats.size();
                chats.push_back(std::move(chat));
            }

            if (!chats.empty()) {
                std::string membersQuery =
                    "SELECT cm.chat_id::text, u.id::text, u.username, u.public_key "
                    "FROM users u "
                    "JOIN chat_members cm ON u.id = cm.user_id "
                    "WHERE cm.chat_id IN ( "
                    "    SELECT c.id FROM chats c "
                    "    JOIN chat_members cm2 ON c.id = cm2.chat_id "
                    "    WHERE cm2.user_id = $1::uuid "
                    "      AND (c.is_group = TRUE OR EXISTS (SELECT 1 FROM messages m WHERE m.chat_id = c.id)) "
                    ") "
                    "ORDER BY cm.joined_at ASC;";

                auto memberRows = txn.exec_params(membersQuery, userId);
                for (const auto& mRow : memberRows) {
                    std::string cId = mRow["chat_id"].as<std::string>();
                    auto it = chatIdToIndex.find(cId);
                    if (it != chatIdToIndex.end()) {
                        ChatMemberInfo member;
                        member.userId = mRow["id"].as<std::string>();
                        member.username = mRow["username"].as<std::string>();
                        member.publicKey = mRow["public_key"].is_null() ? "" : mRow["public_key"].as<std::string>();
                        chats[it->second].members.push_back(std::move(member));
                    }
                }
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to get chats for user {}: {}", userId, e.what());
        }
        return chats;
    }

    std::optional<ChatRecord> ChatRepository::getChatById(const std::string& chatId) {
        if (!isValidUuid(chatId)) {
            return std::nullopt;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            auto chatRows = txn.exec_params(
                "SELECT c.id::text, c.is_group, c.name, "
                "       to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS created_at "
                "FROM chats c WHERE c.id = $1::uuid;",
                chatId
            );
            if (chatRows.empty()) {
                return std::nullopt;
            }

            ChatRecord chat;
            const auto& row = chatRows[0];
            chat.id = row["id"].as<std::string>();
            chat.isGroup = row["is_group"].as<bool>();
            chat.name = row["name"].is_null() ? "" : row["name"].as<std::string>();
            chat.createdAt = row["created_at"].is_null() ? "" : row["created_at"].as<std::string>();

            auto memberRows = txn.exec_params(
                "SELECT u.id::text, u.username, u.public_key "
                "FROM users u "
                "JOIN chat_members cm ON u.id = cm.user_id "
                "WHERE cm.chat_id = $1::uuid "
                "ORDER BY cm.joined_at ASC;",
                chatId
            );
            chat.members.reserve(memberRows.size());
            for (const auto& mRow : memberRows) {
                ChatMemberInfo member;
                member.userId = mRow["id"].as<std::string>();
                member.username = mRow["username"].as<std::string>();
                member.publicKey = mRow["public_key"].is_null() ? "" : mRow["public_key"].as<std::string>();
                chat.members.push_back(std::move(member));
            }
            return chat;
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to get chat {}: {}", chatId, e.what());
            return std::nullopt;
        }
    }

    bool ChatRepository::isMember(const std::string& chatId, const std::string& userId) {
        if (!isValidUuid(chatId) || !isValidUuid(userId)) {
            return false;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            auto res = txn.exec_params(
                "SELECT 1 FROM chat_members WHERE chat_id = $1::uuid AND user_id = $2::uuid;",
                chatId, userId
            );
            return !res.empty();
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to check chat membership: {}", e.what());
            return false;
        }
    }

    bool ChatRepository::isGroup(const std::string& chatId) {
        if (!isValidUuid(chatId)) {
            return false;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            auto res = txn.exec_params(
                "SELECT is_group FROM chats WHERE id = $1::uuid;",
                chatId
            );
            if (res.empty()) return false;
            return res[0]["is_group"].as<bool>(false);
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to check chat type for {}: {}", chatId, e.what());
            return false;
        }
    }

    bool ChatRepository::chatExists(const std::string& chatId) {
        if (!isValidUuid(chatId)) {
            return false;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            auto res = txn.exec_params(
                "SELECT 1 FROM chats WHERE id = $1::uuid;",
                chatId
            );
            return !res.empty();
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to check chat existence: {}", e.what());
            return false;
        }
    }

    std::vector<std::string> ChatRepository::getChatMemberIds(const std::string& chatId) {
        std::vector<std::string> memberIds;
        if (!isValidUuid(chatId)) {
            return memberIds;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            auto rows = txn.exec_params(
                "SELECT user_id::text FROM chat_members WHERE chat_id = $1::uuid;",
                chatId
            );

            memberIds.reserve(rows.size());
            for (const auto& r : rows) {
                memberIds.push_back(r["user_id"].as<std::string>());
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to get chat members for {}: {}", chatId, e.what());
        }
        return memberIds;
    }

    std::vector<ChatMemberInfo> ChatRepository::getChatMembers(const std::string& chatId) {
        std::vector<ChatMemberInfo> members;
        if (!isValidUuid(chatId)) {
            return members;
        }
        try {
            auto connHandle = pool_->acquire();
            pqxx::nontransaction txn(*connHandle);

            auto rows = txn.exec_params(
                "SELECT u.id::text, u.username, u.public_key "
                "FROM users u "
                "JOIN chat_members cm ON u.id = cm.user_id "
                "WHERE cm.chat_id = $1::uuid "
                "ORDER BY cm.joined_at ASC;",
                chatId
            );

            members.reserve(rows.size());
            for (const auto& r : rows) {
                ChatMemberInfo member;
                member.userId = r["id"].as<std::string>();
                member.username = r["username"].as<std::string>();
                member.publicKey = r["public_key"].is_null() ? "" : r["public_key"].as<std::string>();
                members.push_back(std::move(member));
            }
        } catch (const std::exception& e) {
            LOG_ERROR("[DB] Failed to get detailed chat members for {}: {}", chatId, e.what());
        }
        return members;
    }

} // namespace database
