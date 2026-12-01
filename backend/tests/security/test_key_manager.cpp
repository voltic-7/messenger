#include "security/keys/key_manager.h"
#include "test_utils.h"

#include <openssl/bio.h>
#include <openssl/ec.h>
#include <openssl/evp.h>
#include <openssl/pem.h>
#include <openssl/rsa.h>

#include <memory>
#include <string>

namespace {

    using EvpPkeyPtr = std::unique_ptr<EVP_PKEY, decltype(&EVP_PKEY_free)>;
    using EvpCtxPtr = std::unique_ptr<EVP_PKEY_CTX, decltype(&EVP_PKEY_CTX_free)>;
    using BioPtr = std::unique_ptr<BIO, decltype(&BIO_free)>;

    std::string exportPublicKeyPem(EVP_PKEY* pkey) {
        BioPtr bio(BIO_new(BIO_s_mem()), &BIO_free);
        TEST_CHECK(bio != nullptr);
        TEST_CHECK(PEM_write_bio_PUBKEY(bio.get(), pkey) == 1);

        BUF_MEM* mem = nullptr;
        BIO_get_mem_ptr(bio.get(), &mem);
        TEST_CHECK(mem != nullptr && mem->data != nullptr && mem->length > 0);
        return std::string(mem->data, mem->length);
    }

    std::string generateRsaPublicPem(int bits) {
        EvpCtxPtr ctx(EVP_PKEY_CTX_new_id(EVP_PKEY_RSA, nullptr), &EVP_PKEY_CTX_free);
        TEST_CHECK(ctx != nullptr);
        TEST_CHECK(EVP_PKEY_keygen_init(ctx.get()) == 1);
        TEST_CHECK(EVP_PKEY_CTX_set_rsa_keygen_bits(ctx.get(), bits) == 1);

        EVP_PKEY* rawKey = nullptr;
        TEST_CHECK(EVP_PKEY_keygen(ctx.get(), &rawKey) == 1);
        EvpPkeyPtr key(rawKey, &EVP_PKEY_free);
        return exportPublicKeyPem(key.get());
    }

    std::string generateEcPublicPem() {
        EvpCtxPtr ctx(EVP_PKEY_CTX_new_id(EVP_PKEY_EC, nullptr), &EVP_PKEY_CTX_free);
        TEST_CHECK(ctx != nullptr);
        TEST_CHECK(EVP_PKEY_keygen_init(ctx.get()) == 1);
        TEST_CHECK(EVP_PKEY_CTX_set_ec_paramgen_curve_nid(ctx.get(), NID_X9_62_prime256v1) == 1);

        EVP_PKEY* rawKey = nullptr;
        TEST_CHECK(EVP_PKEY_keygen(ctx.get(), &rawKey) == 1);
        EvpPkeyPtr key(rawKey, &EVP_PKEY_free);
        return exportPublicKeyPem(key.get());
    }

} // namespace

int main() {
    std::cout << "Running KeyManager tests..." << std::endl;

    try {
        runTest("Принятие валидного RSA-2048 ключа", []() {
            std::string pem = generateRsaPublicPem(2048);
            TEST_CHECK(security::KeyManager::validateUserPublicKey(pem) == true);
        });

        runTest("Отклонение слабого RSA-1024 ключа", []() {
            std::string weakPem = generateRsaPublicPem(1024);
            TEST_CHECK(security::KeyManager::validateUserPublicKey(weakPem) == false);
        });

        runTest("Отклонение не-RSA ключа (EC P-256)", []() {
            std::string ecPem = generateEcPublicPem();
            TEST_CHECK(security::KeyManager::validateUserPublicKey(ecPem) == false);
        });

        runTest("Отклонение пустого и некорректного PEM", []() {
            TEST_CHECK(security::KeyManager::validateUserPublicKey("") == false);
            TEST_CHECK(security::KeyManager::validateUserPublicKey("not-a-pem-key") == false);
            TEST_CHECK(security::KeyManager::validateUserPublicKey(
                "-----BEGIN PUBLIC KEY-----\ninvalid\n-----END PUBLIC KEY-----"
            ) == false);
        });

        std::cout << "All KeyManager tests passed." << std::endl;
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "\n[FAIL] " << e.what() << std::endl;
        return 1;
    }
}
