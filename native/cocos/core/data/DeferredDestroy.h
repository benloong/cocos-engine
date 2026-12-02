/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <functional>

namespace cc {
class CCObject;
class Component;
class Node;

// The Director owns the commit point while a native component runtime is installed.
namespace deferred {
enum class Cleanup { TIMERS, PRE_DESTROY, RELEASE };
struct Callbacks {
    // true includes an intentional no-op. false stops the lifecycle caller;
    // it must neither commit completion nor enter another script callback.
    bool (*component)(Component *, Cleanup, Node *owner);
    bool (*nodeEvent)(Node *);
    bool (*releaseNode)(Node *);
    // Compatibility adapters can retain their older event route. Pure native
    // runtimes publish the node event directly when this hook is absent.
    bool (*nativeNodeEvents)(){nullptr};
    void (*reportMissingEntry)(){nullptr};
};
void install(const Callbacks *callbacks);
const Callbacks *runtime();
void enqueueScript(std::function<bool()> commit);
bool flush();
bool isCommitting(const CCObject *object);
class CommitScope final {
public:
    explicit CommitScope(const CCObject *object);
    ~CommitScope();
    const CCObject *const object;
    const CommitScope *const previous;
};
} // namespace deferred
} // namespace cc
