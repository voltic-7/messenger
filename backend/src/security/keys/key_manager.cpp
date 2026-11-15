#include "key_manager.h"
#include <openssl/evp.h>
#include <openssl/pem.h>
#include <openssl/rsa.h>
#include <openssl/err.h>
#include <stdexcept>
#include <memory>
#include <mutex>

namespace security {

// Статические переменные для хранения ключей сервера в памяти
static EVP_PKEY* serverKeypair = nullptr;
static std::mutex serverKeyMutex;

void KeyManager::initializeServerKeys() {
    std::lock_guard<std::mutex> lock(serverKeyMutex);
    if (serverKeypair != nullptr) {
        return; // Уже инициализирован
    }

    // 1. Создаем генератор контекста для RSA
    EVP_PKEY_CTX* ctx = EVP_PKEY_CTX_new_id(EVP_PKEY_RSA, nullptr);
    if (!ctx) {
        throw std::runtime_error("Failed to create EVP_PKEY_CTX");
    }

    if (EVP_PKEY_keygen_init(ctx) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        throw std::runtime_error("Failed to init keygen");
    }

    // Задаем стандартную длину ключа RSA (2048 бит)
    if (EVP_PKEY_CTX_set_rsa_keygen_bits(ctx, 2048) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        throw std::runtime_error("Failed to set RSA bits");
    }

    // 2. Генерируем пару ключей (публичный + приватный)
    if (EVP_PKEY_keygen(ctx, &serverKeypair) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        throw std::runtime_error("Failed to generate RSA keypair");
    }

    EVP_PKEY_CTX_free(ctx);
}


std::string KeyManager::getServerPublicKey() {
    if (!serverKeypair) {
        initializeServerKeys();
    }

    // Записываем публичный ключ в текстовый PEM-формат в буфер памяти
    BIO* bio = BIO_new(BIO_s_mem());
    PEM_write_bio_PUBKEY(bio, serverKeypair);

    char* pubKeyData = nullptr;
    long pubKeyLen = BIO_get_mem_data(bio, &pubKeyData);

    std::string pubKeyStr(pubKeyData, pubKeyLen);
    BIO_free(bio);

    return pubKeyStr;
}

bool KeyManager::validateUserPublicKey(const std::string& publicKeyPem) {
    // Проверяем, можно ли прочитать переданный текст как корректный PEM-ключ
    BIO* bio = BIO_new_mem_buf(publicKeyPem.data(), (int)publicKeyPem.size());
    if (!bio) return false;

    EVP_PKEY* userKey = PEM_read_bio_PUBKEY(bio, nullptr, nullptr, nullptr);
    BIO_free(bio);

    if (userKey) {
        EVP_PKEY_free(userKey);
        return true; // Ключ валидный
    }

    return false; // Ключ поврежден или не является RSA-ключом
}

} // namespace security