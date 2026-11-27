#include "key_manager.h"
#include <openssl/evp.h>
#include <openssl/pem.h>

namespace security {

bool KeyManager::validateUserPublicKey(const std::string& publicKeyPem) {
    if (publicKeyPem.empty()) {
        return false;
    }

    BIO* bio = BIO_new_mem_buf(publicKeyPem.data(), static_cast<int>(publicKeyPem.size()));
    if (!bio) {
        return false;
    }

    EVP_PKEY* userKey = PEM_read_bio_PUBKEY(bio, nullptr, nullptr, nullptr);
    BIO_free(bio);

    if (!userKey) {
        return false;
    }

    bool valid = (EVP_PKEY_base_id(userKey) == EVP_PKEY_RSA) && (EVP_PKEY_get_bits(userKey) >= 2048);
    EVP_PKEY_free(userKey);
    return valid;
}

} // namespace security
