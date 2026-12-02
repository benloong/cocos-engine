/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <windows.h>
#include <cstdio>

// Diagnostic application only. Do not change heap/debugger mode to capture a
// release-only teardown fault. The engine and its bindings never install this.
namespace poc_fault {
inline char output[MAX_PATH]{};
inline void address(HANDLE file, const char *label, DWORD64 value) {
    HMODULE module;
    if (!GetModuleHandleExA(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                            reinterpret_cast<LPCSTR>(value), &module)) return;
    char path[MAX_PATH]{}, line[1024];
    GetModuleFileNameA(module, path, MAX_PATH);
    const int length = std::snprintf(line, sizeof(line), "%s address=%llx offset=%llx %s\n", label, value,
                                     value - reinterpret_cast<DWORD64>(module), path);
    DWORD written;
    WriteFile(file, line, static_cast<DWORD>(length), &written, nullptr);
}
inline LONG WINAPI capture(EXCEPTION_POINTERS *exception) {
    HANDLE file = CreateFileA(output, GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) return EXCEPTION_CONTINUE_SEARCH;
    address(file, "FAULT", exception->ContextRecord->Rip);
    const auto stack = exception->ContextRecord->Rsp;
    MEMORY_BASIC_INFORMATION region{};
    if (VirtualQuery(reinterpret_cast<const void *>(stack), &region, sizeof(region))) {
        const auto end = reinterpret_cast<DWORD64>(region.BaseAddress) + region.RegionSize;
        const auto limit = (end - stack) / sizeof(DWORD64);
        for (size_t i = 0; i < limit && i < 512; ++i) {
            address(file, "STACK_CANDIDATE", reinterpret_cast<const DWORD64 *>(stack)[i]);
        }
    }
    FlushFileBuffers(file);
    CloseHandle(file);
    return EXCEPTION_CONTINUE_SEARCH;
}
inline void install() {
    const auto length = GetEnvironmentVariableA("CC_POC_FAULT_LOG", output, MAX_PATH);
    if (length && length < MAX_PATH) SetUnhandledExceptionFilter(capture);
}
} // namespace poc_fault
