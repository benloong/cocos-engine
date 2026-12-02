/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iterator>
#include <string>
#include "base/Ptr.h"
#include "base/RefCounted.h"
#include "core/platform/Debug.h"

int cocos_main(int, const char **) { return 0; }

namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "OBJECT_DIAGNOSTICS_FAILED %s\n", message);
        std::abort();
    }
}

#if CC_REF_LEAK_DETECTION
class Lease final : public cc::RefCounted {
    const char *getLeakTypeName() const override { return "DiagnosticLease"; }
};
#endif
} // namespace

int main(int argc, char **argv) {
    check(argc == 2, "supply an output file for the Windows logger");
    cc::Log::setLogFile(argv[1]);
    constexpr uint32_t id = 900001;
    using cc::debug::DebugMode;
#if CC_DEBUG > 0
    cc::debugInfos[id] = "typed %s %d %f";
#endif
    cc::debug::warnID(id, "node", -7, 1.25F, 42U, ccstd::string("extra"));
    cc::debug::errorID(id);
    cc::debug::assertID(true, id, "skipped");
    ccstd::any args[]{0, ccstd::string("%s"), "nested", 2U, -3, 0.5F};
    cc::debug::printLog(DebugMode::VERBOSE, "boxed %s", args, 5);
    cc::debug::printLog(DebugMode::VERBOSE, "literal %x %s", args + 1, 1);
    ccstd::any bad[]{0, "valid", 1.0, "unreachable"};
    cc::debug::printLog(DebugMode::WARN, "invalid %s", bad, 3);
    ccstd::any boxed = ccstd::string("from-any");
    cc::debug::logID(id, boxed);
#if CC_REF_LEAK_DETECTION
    {
        cc::IntrusivePtr<Lease> first(new Lease());
        cc::IntrusivePtr<Lease> second(first);
        cc::RefCounted::printLeaks();
        second.reset();
        cc::RefCounted::printLeaks();
    }
    cc::debug::printLog(DebugMode::VERBOSE, "after last release", nullptr, 0);
    cc::RefCounted::printLeaks();
#endif
    cc::Log::close();
    std::ifstream file(argv[1]);
    const std::string log{std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>()};
    auto contains = [&](const char *s) { return log.find(s) != std::string::npos; };
#if CC_DEBUG > 0
    check(contains("warn typed node -7 1.250000 42 extra") && contains("error typed %s %d %f") &&
              contains("log typed from-any %d %f"),
          "debug IDs, empty pack and boxed argument");
#else
    check(contains("warn 900001,") && contains("details. node -7 1.250000 42 extra") &&
              contains("error 900001,") && contains("details. from-any"),
          "release IDs, empty pack and boxed argument");
#endif
    check(contains("log boxed nested 2 -3 0.500000") && contains("log literal %x %s nested"), "replacement and extra arguments");
    check(contains("format \"invalid %s\", parameter index: 2") && !contains("warn invalid valid") &&
              !contains("unreachable") && !contains("skipped"),
          "first unsupported parameter stops the record");
#if CC_REF_LEAK_DETECTION
    const auto after = log.find("after last release");
    check(contains("'DiagnosticLease'") && contains("reference count 2.") && contains("reference count 1.") &&
              after != std::string::npos && log.find("'DiagnosticLease'", after) == std::string::npos,
          "last intrusive release removes the diagnostic record");
#endif
    std::puts("OBJECT_DIAGNOSTICS_VERIFIED");
}
