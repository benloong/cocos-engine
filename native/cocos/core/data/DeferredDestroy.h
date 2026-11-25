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
    void (*component)(Component *, Cleanup, Node *owner);
    void (*nodeEvent)(Node *);
    void (*releaseNode)(Node *);
};
void install(const Callbacks *callbacks);
const Callbacks *runtime();
void enqueueScript(std::function<void()> commit);
void flush();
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
