/****************************************************************************
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
****************************************************************************/

#include "core/data/Object.h"
#include <algorithm>
#include <memory>
#include "base/Log.h"
#include "base/Ptr.h"
#include "base/std/container/vector.h"
#include "core/data/DeferredDestroy.h"
#include "core/platform/Debug.h"

namespace cc {
detail::ObjectClass CCObject::CLASS{nullptr};

namespace {
struct ScriptRequest {
    std::function<bool()> commit;
    bool completed{false};
};
struct Entry {
    IntrusivePtr<CCObject> object;
    std::shared_ptr<ScriptRequest> script;
    bool atScriptUpdate{false};
};
ccstd::vector<Entry> objectsToDestroy;
const deferred::Callbacks *callbacks{nullptr};
const deferred::CommitScope *currentCommit{nullptr};
}

namespace deferred {
CommitScope::CommitScope(const CCObject *target) : object(target), previous(currentCommit) { currentCommit = this; }
CommitScope::~CommitScope() { currentCommit = previous; }

bool isCommitting(const CCObject *object) {
    for (auto *scope = currentCommit; scope; scope = scope->previous) {
        if (scope->object == object) return true;
    }
    return false;
}

const Callbacks *runtime() { return callbacks; }

void install(const Callbacks *next) {
    callbacks = next;
    if (!next) {
        // Release VM handles before shutdown. Engine teardown drains native requests.
        objectsToDestroy.erase(std::remove_if(objectsToDestroy.begin(), objectsToDestroy.end(),
            [](const Entry &entry) { return !entry.object; }), objectsToDestroy.end());
    }
}

void enqueueScript(std::function<bool()> commit) {
    objectsToDestroy.push_back({nullptr, std::make_shared<ScriptRequest>(ScriptRequest{std::move(commit)})});
}

static bool flushQueue(bool includeScriptUpdateRequests) {
    // Match the Web queue: each invocation fixes its count, including nested
    // flushes, but looks up each entry in the live queue.
    const auto count = objectsToDestroy.size();
    for (size_t index = 0; index < count; ++index) {
        if (index >= objectsToDestroy.size()) {
            if (callbacks && callbacks->reportMissingEntry) callbacks->reportMissingEntry();
            return false;
        }
        // A callback may drain or reallocate the queue before it returns.
        const auto entry = objectsToDestroy[index];
        if (entry.atScriptUpdate && !includeScriptUpdateRequests) continue;
        if (entry.object) {
            if (entry.object->isValid() && !entry.object->destroyImmediate()) return false;
        } else if (callbacks && !entry.script->completed) {
            if (!entry.script->commit()) return false;
            entry.script->completed = true;
        }
    }
    const auto consumed = std::min(count, objectsToDestroy.size());
    const auto end = objectsToDestroy.begin() + consumed;
    if (includeScriptUpdateRequests) {
        objectsToDestroy.erase(objectsToDestroy.begin(), end);
    } else {
        objectsToDestroy.erase(std::remove_if(objectsToDestroy.begin(), end,
            [](const Entry &entry) { return !entry.atScriptUpdate; }), end);
    }
    return true;
}

bool flush() { return flushQueue(true); }

bool flushForRender() { return runtime() || flushQueue(false); }
} // namespace deferred

bool CCObject::deferredDestroy() {
    return deferred::runtime() || deferred::flush();
}

CCObject::CCObject(ccstd::string name /* = ""*/)
: _name(std::move(name)) {
}

CCObject::~CCObject() = default;

void CCObject::destruct() {
    _name.clear();
}

bool CCObject::destroy() {
    return requestDestroy(false);
}

bool CCObject::requestDestroy(bool atScriptUpdate) {
    if (static_cast<bool>(_objFlags & Flags::DESTROYED)) {
        debug::warnID(5000);
        return false;
    }

    if (static_cast<bool>(_objFlags & Flags::TO_DESTROY)) {
        // Legacy JSB sets the flag and owns the request before calling _destroy.
        // A native request already owns an entry and must reject a repeat.
        return std::none_of(objectsToDestroy.begin(), objectsToDestroy.end(),
                            [this](const Entry &entry) { return entry.object.get() == this; });
    }

    _objFlags |= Flags::TO_DESTROY;
    objectsToDestroy.push_back({this, {}, atScriptUpdate});

    //NOTE: EDITOR's deferredDestroyTimer trigger from ts
    return true;
}

bool CCObject::destroyImmediate() {
    if (static_cast<bool>(_objFlags & Flags::DESTROYED)) {
        debug::errorID(5000);
        return true;
    }

    if (!onPreDestroyResult()) return false;

    _objFlags |= Flags::DESTROYED;
    return true;
}

bool isObjectValid(CCObject *value, bool strictMode /* = false*/) {
    if (value == nullptr) {
        return false;
    }

    return !(value->_objFlags & (strictMode ? (CCObject::Flags::DESTROYED | CCObject::Flags::TO_DESTROY) : CCObject::Flags::DESTROYED));
}

} // namespace cc
