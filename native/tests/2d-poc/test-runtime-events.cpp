/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include "core/event/RuntimeEventTarget.h"

namespace {
void require(bool condition, const char *message) {
    if (!condition) { std::fprintf(stderr, "%s\n", message); std::abort(); }
}
struct Listener final : cc::RuntimeEventTarget::Listener {
    explicit Listener(std::function<bool()> fn) : run(std::move(fn)) { ++alive; }
    ~Listener() override { --alive; }
    bool invoke(const cc::RuntimeEventTarget::Event &) override { return run(); }
    std::function<bool()> run;
    static int alive;
};
int Listener::alive{0};
void on(cc::RuntimeEventTarget &events, const char *name, uint64_t id, std::function<bool()> callback, bool once = false, uint64_t target = 1) {
    auto *listener = new Listener(std::move(callback));
    listener->addRef();
    listener->callback = id;
    listener->target = target;
    listener->once = once;
    events.on(name, listener);
    listener->release();
}
}
int main() {
    cc::RuntimeEventTarget events;
    std::string trace;
    on(events, "change", 1, [&] {
        trace += 'a';
        events.off("change", 2, 1);
        on(events, "change", 4, [&] { trace += 'd'; return true; });
        return true;
    });
    on(events, "change", 2, [&] { trace += 'b'; return true; });
    on(events, "change", 3, [&] { trace += 'c'; return true; });
    on(events, "change", 1, [&] { trace += 'x'; return true; });
    require(Listener::alive == 3, "duplicate listener leaked");
    require(events.emit("change") && trace == "ac", "dispatch mutation snapshot");
    trace.clear();
    require(events.emit("change") && trace == "adc", "CallbacksInvoker fast removal order");
    events.clear();
    require(Listener::alive == 0 && !events.has("change"), "clear ownership");

    on(events, "nested", 1, [&] { trace += 'o'; return events.emit("nested"); }, true);
    on(events, "nested", 2, [&] { trace += 'n'; return true; }, false, 2);
    trace.clear();
    require(events.emit("nested") && trace == "onn", "once removed before reentrant dispatch");
    events.removeTarget(2);
    require(Listener::alive == 0, "target removal ownership");

    on(events, "clear", 1, [&] { events.clear(); return true; });
    on(events, "clear", 2, [&] { require(false, "clear during dispatch failed"); return true; });
    require(events.emit("clear") && Listener::alive == 0, "clear during dispatch ownership");
    on(events, "error", 1, [] { return false; });
    on(events, "error", 2, [] { require(false, "dispatch continued after failure"); return true; });
    require(!events.emit("error"), "failure status");
    events.clear();
    require(Listener::alive == 0, "failure cleanup ownership");
    std::puts("NATIVE_RUNTIME_EVENTS_OK");
}
