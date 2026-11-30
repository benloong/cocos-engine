/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
// Standalone Windows diagnostic host; never linked into the engine/player.
#include <Windows.h>

#include <DbgHelp.h>
#include <cstdio>
#include <string>
#include <vector>
struct Module {
    DWORD64 base;
    DWORD size;
    std::wstring path;
};
int wmain(int argc, wchar_t** argv) {
    if (argc != 4) {
        std::fputs("usage: startup-debugger player.exe log.txt dump.dmp\n", stderr);
        return 2;
    }
    std::wstring executable = argv[1], directory = executable.substr(0, executable.find_last_of(L"/\\"));
    auto log = CreateFileW(argv[2], GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    SECURITY_ATTRIBUTES security{sizeof(security), nullptr, TRUE};
    auto output = CreateFileW((std::wstring(argv[2]) + L".player.log").c_str(), GENERIC_WRITE, FILE_SHARE_READ, &security, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    startup.dwFlags = STARTF_USESTDHANDLES;
    startup.hStdOutput = output;
    startup.hStdError = output;
    startup.hStdInput = CreateFileW(L"NUL", GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, &security, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    PROCESS_INFORMATION process{};
    std::wstring command = L"\"" + executable + L"\"";
    auto write = [&](const std::string& text) {
        DWORD size;
        WriteFile(log, text.data(), static_cast<DWORD>(text.size()), &size, nullptr);
        FlushFileBuffers(log);
    };
    if (log == INVALID_HANDLE_VALUE || output == INVALID_HANDLE_VALUE || startup.hStdInput == INVALID_HANDLE_VALUE ||
        !CreateProcessW(executable.c_str(), command.data(), nullptr, nullptr, TRUE, DEBUG_ONLY_THIS_PROCESS | CREATE_NO_WINDOW, nullptr, directory.c_str(), &startup, &process)) {
        write("CREATE_PROCESS_FAILED " + std::to_string(GetLastError()) + "\n");
        if (startup.hStdInput != INVALID_HANDLE_VALUE) CloseHandle(startup.hStdInput);
        if (output != INVALID_HANDLE_VALUE) CloseHandle(output);
        if (log != INVALID_HANDLE_VALUE) CloseHandle(log);
        return 3;
    }
    write("PROCESS_CREATED " + std::to_string(process.dwProcessId) + "\n");
    std::vector<Module> modules;
    DEBUG_EVENT event{};
    bool ended = false;
    DWORD result = 0;
    const auto started = GetTickCount64();
    while (!ended) {
        if (GetTickCount64() - started > 120000) {
            TerminateProcess(process.hProcess, 4);
            write("TIMEOUT\n");
        }
        if (!WaitForDebugEvent(&event, 1000)) continue;
        DWORD continuation = DBG_CONTINUE;
        HANDLE file = nullptr;
        DWORD64 base = 0;
        if (event.dwDebugEventCode == CREATE_PROCESS_DEBUG_EVENT) {
            file = event.u.CreateProcessInfo.hFile;
            base = reinterpret_cast<DWORD64>(event.u.CreateProcessInfo.lpBaseOfImage);
        }
        if (event.dwDebugEventCode == LOAD_DLL_DEBUG_EVENT) {
            file = event.u.LoadDll.hFile;
            base = reinterpret_cast<DWORD64>(event.u.LoadDll.lpBaseOfDll);
        }
        if (base) {
            wchar_t name[32768]{};
            if (file) GetFinalPathNameByHandleW(file, name, 32768, FILE_NAME_NORMALIZED);
            IMAGE_DOS_HEADER dos{};
            IMAGE_NT_HEADERS64 nt{};
            SIZE_T bytes;
            ReadProcessMemory(process.hProcess, reinterpret_cast<void*>(base), &dos, sizeof(dos), &bytes);
            ReadProcessMemory(process.hProcess, reinterpret_cast<void*>(base + dos.e_lfanew), &nt, sizeof(nt), &bytes);
            modules.push_back({base, nt.OptionalHeader.SizeOfImage, name});
            char path[32768]{};
            WideCharToMultiByte(CP_UTF8, 0, name, -1, path, sizeof(path), nullptr, nullptr);
            write("MODULE " + std::to_string(base) + " " + path + "\n");
            if (file) CloseHandle(file);
        }
        if (event.dwDebugEventCode == EXCEPTION_DEBUG_EVENT) {
            auto& exception = event.u.Exception;
            const auto code = exception.ExceptionRecord.ExceptionCode;
            if (code != EXCEPTION_BREAKPOINT && code != EXCEPTION_SINGLE_STEP) continuation = DBG_EXCEPTION_NOT_HANDLED;
            if (!exception.dwFirstChance || code == 0xc0000008) {
                char line[512];
                sprintf_s(line, "%s code=%08lx address=%p thread=%lu\n", exception.dwFirstChance ? "FIRST_CHANCE" : "SECOND_CHANCE", code, exception.ExceptionRecord.ExceptionAddress, event.dwThreadId);
                write(line);
                auto thread = OpenThread(THREAD_ALL_ACCESS, FALSE, event.dwThreadId);
                CONTEXT context{};
                context.ContextFlags = CONTEXT_ALL;
                GetThreadContext(thread, &context);
                const auto originalContext = context;
                SymInitialize(process.hProcess, nullptr, TRUE);
                STACKFRAME64 frame{};
                frame.AddrPC.Offset = context.Rip;
                frame.AddrFrame.Offset = context.Rbp;
                frame.AddrStack.Offset = context.Rsp;
                frame.AddrPC.Mode = frame.AddrFrame.Mode = frame.AddrStack.Mode = AddrModeFlat;
                for (int i = 0; i < 64; ++i) {
                    const auto address = i == 0 ? context.Rip : frame.AddrPC.Offset;
                    for (const auto& module : modules)
                        if (address >= module.base && address - module.base < module.size) {
                            char path[32768]{};
                            WideCharToMultiByte(CP_UTF8, 0, module.path.c_str(), -1, path, sizeof(path), nullptr, nullptr);
                            sprintf_s(line, "FRAME %d address=%llx offset=%llx ", i, address, address - module.base);
                            write(line);
                            write(path);
                            write("\n");
                            break;
                        }
                    if (!StackWalk64(IMAGE_FILE_MACHINE_AMD64, process.hProcess, thread, &frame, &context, nullptr, SymFunctionTableAccess64, SymGetModuleBase64, nullptr)) break;
                }
                EXCEPTION_POINTERS pointers{&exception.ExceptionRecord, const_cast<CONTEXT*>(&originalContext)};
                MINIDUMP_EXCEPTION_INFORMATION information{event.dwThreadId, &pointers, FALSE};
                auto dump = CreateFileW(argv[3], GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
                write(MiniDumpWriteDump(process.hProcess, process.dwProcessId, dump, static_cast<MINIDUMP_TYPE>(MiniDumpWithThreadInfo | MiniDumpWithIndirectlyReferencedMemory), &information, nullptr, nullptr) ? "DUMP_WRITTEN\n" : "DUMP_FAILED\n");
                CloseHandle(dump);
                CloseHandle(thread);
                SymCleanup(process.hProcess);
            }
        }
        if (event.dwDebugEventCode == EXIT_PROCESS_DEBUG_EVENT) {
            result = event.u.ExitProcess.dwExitCode;
            ended = true;
            write("PROCESS_EXIT " + std::to_string(result) + "\n");
        }
        ContinueDebugEvent(event.dwProcessId, event.dwThreadId, continuation);
    }
    CloseHandle(startup.hStdInput);
    CloseHandle(process.hProcess);
    CloseHandle(process.hThread);
    CloseHandle(output);
    CloseHandle(log);
    return static_cast<int>(result);
}
