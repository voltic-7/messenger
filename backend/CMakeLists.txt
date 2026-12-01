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

set(CORE_SOURCES
    src/config/config.cpp
    src/config/config.h
    src/logger/logger.cpp
    src/logger/logger.h
    src/security/crypto/crypto_service.cpp
    src/security/crypto/crypto_service.h
    src/security/keys/key_manager.cpp
    src/security/keys/key_manager.h
    src/transport/ws/hub/ws_connection_manager.cpp
    src/transport/ws/hub/ws_connection_manager.h
)

add_library(backend_core_lib STATIC ${CORE_SOURCES})
target_include_directories(backend_core_lib PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
target_link_libraries(backend_core_lib PUBLIC
    Crow::Crow
    fmt::fmt
    nlohmann_json::nlohmann_json
    OpenSSL::Crypto
    Threads::Threads
)

file(GLOB_RECURSE SERVER_SOURCES CONFIGURE_DEPENDS
    "${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp"
    "${CMAKE_CURRENT_SOURCE_DIR}/src/*.h"
)
foreach(core_file ${CORE_SOURCES})
    list(REMOVE_ITEM SERVER_SOURCES "${CMAKE_CURRENT_SOURCE_DIR}/${core_file}")
endforeach()

add_executable(backend_server ${SERVER_SOURCES})
target_link_libraries(backend_server PRIVATE
    backend_core_lib
    OpenSSL::SSL
    PkgConfig::PQXX
)

enable_testing()

function(add_backend_test target_name source_file ctest_name)
    add_executable(${target_name} ${source_file})
    target_include_directories(${target_name} PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/tests")
    target_link_libraries(${target_name} PRIVATE backend_core_lib)
    add_test(NAME ${ctest_name} COMMAND ${target_name})
endfunction()

if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/tests/crypto/test_crypto.cpp")
    add_backend_test(test_crypto tests/crypto/test_crypto.cpp CryptoTests)
endif()
add_backend_test(test_key_manager tests/security/test_key_manager.cpp KeyManagerTests)
add_backend_test(test_core_utils tests/common/test_core_utils.cpp CoreUtilsTests)
add_backend_test(test_http_utils tests/transport/test_http_utils.cpp HttpUtilsTests)
add_backend_test(test_ws_connection_manager tests/transport/test_ws_connection_manager.cpp WsConnectionManagerTests)
