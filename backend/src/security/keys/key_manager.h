#pragma once

#include <string>
#include <utility>

namespace security {

    class KeyManager {
    public:
        // Initialize key manager (generate or load server RSA keys)
        static void initializeServerKeys();

        // Get server public key PEM string
        static std::string getServerPublicKey();

        // Validate user public key PEM string before storing in DB
        static bool validateUserPublicKey(const std::string& publicKeyPem);
    };

} // namespace security
