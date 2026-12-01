#include "transport/ws/hub/ws_connection_manager.h"
#include "test_utils.h"

#include <string>
#include <vector>

namespace {

    class FakeWsConnection : public crow::websocket::connection {
    public:
        std::vector<std::string> sentTexts;

        void send_binary(std::string) override {}
        void send_text(std::string msg) override { sentTexts.push_back(std::move(msg)); }
        void send_ping(std::string) override {}
        void send_pong(std::string) override {}
        void close(std::string const&, uint16_t) override {}
        std::string get_remote_ip() override { return "127.0.0.1"; }
        uint16_t get_remote_port() override { return 12345; }
        std::string get_subprotocol() const override { return ""; }
    };

} // namespace

int main() {
    std::cout << "Running WsConnectionManager tests..." << std::endl;

    try {
        runTest("Добавление подключения и поиск пользователя по сокету", []() {
            transport::ws::WsConnectionManager manager;
            FakeWsConnection conn;

            manager.addConnection("user-1", &conn);
            TEST_CHECK(manager.getUserIdByConn(&conn) == "user-1");

            manager.sendToUser("user-1", "hello");
            TEST_CHECK(conn.sentTexts.size() == 1);
            TEST_CHECK(conn.sentTexts[0] == "hello");
        });

        runTest("Несколько вкладок одного пользователя и удаление одной из них", []() {
            transport::ws::WsConnectionManager manager;
            FakeWsConnection tab1;
            FakeWsConnection tab2;

            manager.addConnection("user-1", &tab1);
            manager.addConnection("user-1", &tab2);
            manager.sendToUser("user-1", "msg-1");

            TEST_CHECK(tab1.sentTexts.size() == 1);
            TEST_CHECK(tab2.sentTexts.size() == 1);

            manager.removeConnectionByConn(&tab1);
            TEST_CHECK(manager.getUserIdByConn(&tab1).empty());
            TEST_CHECK(manager.getUserIdByConn(&tab2) == "user-1");

            manager.sendToUser("user-1", "msg-2");
            TEST_CHECK(tab1.sentTexts.size() == 1);
            TEST_CHECK(tab2.sentTexts.size() == 2);
            TEST_CHECK(tab2.sentTexts[1] == "msg-2");

            manager.removeConnectionByConn(&tab2);
            manager.sendToUser("user-1", "msg-3");
            TEST_CHECK(tab2.sentTexts.size() == 2);
        });

        runTest("Перепривязка сокета другому пользователю", []() {
            transport::ws::WsConnectionManager manager;
            FakeWsConnection conn;

            manager.addConnection("user-1", &conn);
            manager.addConnection("user-2", &conn);

            TEST_CHECK(manager.getUserIdByConn(&conn) == "user-2");
            manager.sendToUser("user-1", "for-user-1");
            TEST_CHECK(conn.sentTexts.empty());

            manager.sendToUser("user-2", "for-user-2");
            TEST_CHECK(conn.sentTexts.size() == 1);
            TEST_CHECK(conn.sentTexts[0] == "for-user-2");
        });

        runTest("Безопасная обработка nullptr и оффлайн-пользователей", []() {
            transport::ws::WsConnectionManager manager;
            FakeWsConnection unknownConn;

            manager.addConnection("", &unknownConn);
            manager.addConnection("user-1", nullptr);
            manager.removeConnectionByConn(nullptr);
            manager.removeConnectionByConn(&unknownConn);
            manager.sendToUser("", "ignored");
            manager.sendToUser("offline-user", "ignored");

            TEST_CHECK(manager.getUserIdByConn(&unknownConn).empty());
            TEST_CHECK(unknownConn.sentTexts.empty());
        });

        std::cout << "All WsConnectionManager tests passed." << std::endl;
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "\n[FAIL] " << e.what() << std::endl;
        return 1;
    }
}
