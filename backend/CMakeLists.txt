cmake_minimum_required(VERSION 3.16)
project(messenger_backend CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(backend_server src/main.cpp)

find_package(Threads REQUIRED)
target_link_libraries(backend_server PRIVATE Threads::Threads)
