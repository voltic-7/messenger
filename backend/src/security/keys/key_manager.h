#pragma once

#include <string>
#include <utility>

namespace security {

    class KeyManager {
    public:
        // Инициализация менеджера ключей (генерация или загрузка RSA-пар для сервера)
        static void initializeServerKeys();

        // Получение публичного ключа сервера в формате строки (для отправки клиентам)
        static std::string getServerPublicKey();

        // Проверка корректности публичного ключа пользователя (валидация перед сохранением в БД)
        static bool validateUserPublicKey(const std::string& publicKeyPem);
    };

} // namespace security