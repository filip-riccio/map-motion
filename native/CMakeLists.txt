cmake_minimum_required(VERSION 3.21)
project(map-motion-native-renderer LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(MLN_WITH_NODE OFF CACHE BOOL "" FORCE)
set(MLN_WITH_GLFW OFF CACHE BOOL "" FORCE)
set(MLN_WITH_OPENGL ON CACHE BOOL "" FORCE)
set(MLN_WITH_EGL ON CACHE BOOL "" FORCE)
set(MLN_WITH_X11 OFF CACHE BOOL "" FORCE)
set(MLN_WITH_WAYLAND OFF CACHE BOOL "" FORCE)
set(MLN_WITH_WERROR OFF CACHE BOOL "" FORCE)

add_subdirectory(.vendor/maplibre-native EXCLUDE_FROM_ALL)

add_executable(map-motion-render render.cpp)
target_link_libraries(map-motion-render PRIVATE mbgl-core)
target_include_directories(map-motion-render PRIVATE
    .vendor/maplibre-native/vendor/rapidjson/include
)
