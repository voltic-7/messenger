cmake_minimum_required(VERSION 3.20)
project(messenger_backend CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)
find_package(OpenSSL REQUIRED)
find_package(fmt REQUIRED)
find_package(nlohmann_json REQUIRED)

find_package(PkgConfig REQUIRED)
pkg_check_modules(PQXX REQUIRED IMPORTED_TARGET libpqxx)

include(FetchContent)
set(CROW_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(CROW_BUILD_TESTS OFF CACHE BOOL "" FORCE)
FetchContent_Declare(
    Crow
    GIT_REPOSITORY https://github.com/CrowCpp/Crow.git
    GIT_TAG v1.3.5
    GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(Crow)

file(GLOB_RECURSE SOURCES CONFIGURE_DEPENDS
    "${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp"
    "${CMAKE_CURRENT_SOURCE_DIR}/src/*.h"
)

add_executable(backend_server ${SOURCES})
target_include_directories(backend_server PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/src")
target_link_libraries(backend_server PRIVATE
    Crow::Crow
    fmt::fmt
    nlohmann_json::nlohmann_json
    OpenSSL::SSL
    OpenSSL::Crypto
    PkgConfig::PQXX
    Threads::Threads
)

if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/tests/crypto/test_crypto.cpp")
    enable_testing()
    add_executable(test_crypto
        tests/crypto/test_crypto.cpp
        src/security/crypto/crypto_service.cpp
        src/config/config.cpp
        src/logger/logger.cpp
    )
    target_include_directories(test_crypto PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/src")
    target_link_libraries(test_crypto PRIVATE
        fmt::fmt
        nlohmann_json::nlohmann_json
        OpenSSL::Crypto
        Threads::Threads
    )
    add_test(NAME CryptoTests COMMAND test_crypto)
endif()
