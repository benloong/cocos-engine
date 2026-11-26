# Default only the player configuration covered by the Windows/V8 acceptance suite.
# An existing cache value or an explicit -DCC_NATIVE_COMPONENT_API=OFF takes precedence.
set(_cc_native_component_default OFF)
if(WIN32 AND CMAKE_SIZEOF_VOID_P EQUAL 8
   AND CMAKE_CXX_COMPILER_ID STREQUAL "MSVC"
   AND CMAKE_CXX_COMPILER_ARCHITECTURE_ID STREQUAL "x64"
   AND CMAKE_BUILD_TYPE STREQUAL "Release" AND NOT CMAKE_CONFIGURATION_TYPES
   AND USE_SE_V8 AND NOT USE_SE_JSVM AND NOT USE_SE_NAPI AND NOT USE_SE_SM
   AND NOT CC_EDITOR)
    set(_cc_native_component_default ON)
endif()
option(CC_NATIVE_COMPONENT_API "Use native component ownership and lifecycle on V8 players" ${_cc_native_component_default})
unset(_cc_native_component_default)
