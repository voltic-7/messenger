#pragma once

#include <string>

namespace security {

    class KeyManager {
    public:
        // Validate user RSA public key PEM string (>= 2048 bits) before storing in DB
        static bool validateUserPublicKey(const std::string& publicKeyPem);
    };

} // namespace security
