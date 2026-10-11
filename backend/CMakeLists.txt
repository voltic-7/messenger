cmake_minimum_required(VERSION 3.16)
set(VCPKG_MANIFEST_INSTALL OFF)
project(messenger_backend CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(backend_server src/main.cpp)

# Автоматический выбор триплета для MinGW (если компилятор MinGW в CLion)
if(WIN32 AND MINGW AND NOT DEFINED VCPKG_TARGET_TRIPLET)
    set(VCPKG_TARGET_TRIPLET "x64-mingw-dynamic" CACHE STRING "")
endif()

find_package(Threads REQUIRED)
# Поиск библиотек из vcpkg
find_package(Crow CONFIG QUIET)
find_package(nlohmann_json CONFIG QUIET)
find_package(fmt CONFIG QUIET)
find_package(OpenSSL QUIET)
find_package(libpqxx CONFIG QUIET)

if(TARGET Crow::Crow)
    target_link_libraries(backend_server PRIVATE Crow::Crow)
endif()

target_link_libraries(backend_server PRIVATE Threads::Threads)

if(WIN32)
    target_link_libraries(backend_server PRIVATE ws2_32 mswsock)
endif()

if(TARGET nlohmann_json::nlohmann_json)
    target_link_libraries(backend_server PRIVATE nlohmann_json::nlohmann_json)
endif()

if(TARGET fmt::fmt)
    target_link_libraries(backend_server PRIVATE fmt::fmt)
endif()

if(TARGET OpenSSL::SSL)
    target_link_libraries(backend_server PRIVATE OpenSSL::SSL OpenSSL::Crypto)
endif()

if(TARGET libpqxx::pqxx)
    target_link_libraries(backend_server PRIVATE libpqxx::pqxx)
endif()
