#pragma once

#include <cctype>
#include <string_view>

namespace database {

    inline bool isValidUuid(std::string_view str) {
        if (str.size() != 36) {
            return false;
        }
        for (size_t i = 0; i < 36; ++i) {
            if (i == 8 || i == 13 || i == 18 || i == 23) {
                if (str[i] != '-') {
                    return false;
                }
            } else if (!std::isxdigit(static_cast<unsigned char>(str[i]))) {
                return false;
            }
        }
        return true;
    }

} // namespace database
