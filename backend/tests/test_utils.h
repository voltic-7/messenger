#pragma once

#include <iostream>
#include <sstream>
#include <stdexcept>

#define TEST_CHECK(cond)                                                       \
    do {                                                                       \
        if (!(cond)) {                                                         \
            std::ostringstream oss;                                            \
            oss << __FILE__ << ":" << __LINE__ << ": check failed: " << #cond; \
            throw std::runtime_error(oss.str());                               \
        }                                                                      \
    } while (false)

template <typename Fn>
void runTest(const char* name, Fn&& fn) {
    std::cout << "[TEST] " << name << "... " << std::flush;
    fn();
    std::cout << "OK" << std::endl;
}
