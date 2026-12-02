/****************************************************************************
 Copyright (c) 2022-2023 Xiamen Yaji Software Co., Ltd.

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

#include "bindings/utils/BindingUtils.h"
#include <memory>
#include <set>
#include <unordered_map>
#include "2d/renderer/RenderDrawInfo.h"
#include "2d/renderer/RenderEntity.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeLifetimeObserver.h"

namespace cc::bindings {
namespace {
std::set<NativeMemorySharedToScriptActor*> sharedActors;
bool sharedCleanupInstalled{false};

class NodeSharedMemory final : public NodeLifetimeObserver {
public:
    explicit NodeSharedMemory(Node *node) : _key(node) { setNode(node); }
    NativeMemorySharedToScriptActor actor;

private:
    void onNodeDestroyed() override;
    Node *const _key;
};
std::unordered_map<Node *, std::unique_ptr<NodeSharedMemory>> nodeSharedMemory;

void NodeSharedMemory::onNodeDestroyed() {
    nodeSharedMemory.erase(_key);
}
} // namespace

se::Object *getNodeSharedArrayBuffer(Node *node) {
    // Allocation may run GC. The projection never keeps the Node alive after
    // this call, but its existing owning reference must survive allocation.
    IntrusivePtr<Node> lifetime;
    if (node->getRefCount()) lifetime.reset(node);
    auto &entry = nodeSharedMemory[node];
    if (!entry) entry = std::make_unique<NodeSharedMemory>(node);
    auto &actor = entry->actor;
    if (!actor.getSharedArrayBufferObject()) actor.initialize(node->getSharedMemoryData(), Node::SHARED_MEMORY_BYTE_LENGTH);
    return actor.getSharedArrayBufferObject();
}

NativeMemorySharedToScriptActor::~NativeMemorySharedToScriptActor() {
    destroy();
}

void NativeMemorySharedToScriptActor::initialize(void* ptr, uint32_t byteLength) {
    CC_ASSERT_NULL(_sharedArrayBufferObject);
    // The callback of freeing buffer is empty since the memory is managed in native,
    // the external array buffer just holds a reference to the memory.
    _sharedArrayBufferObject = se::Object::createExternalArrayBufferObject(ptr, byteLength, [](void* /*contents*/, size_t /*byteLength*/, void* /*userData*/) {});
    _sharedArrayBufferObject->root();
    sharedActors.insert(this);
    if (!sharedCleanupInstalled) {
        sharedCleanupInstalled = true;
        se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
            // Native owners may survive this VM. Drop their VM handles while
            // the old isolate is still valid; the next access initializes a
            // new buffer view over the same native memory.
            while (!sharedActors.empty()) (*sharedActors.begin())->destroy();
            sharedCleanupInstalled = false;
        });
    }
}

void NativeMemorySharedToScriptActor::destroy() {
    if (_sharedArrayBufferObject != nullptr) {
        sharedActors.erase(this);
        _sharedArrayBufferObject->unroot();
        _sharedArrayBufferObject->decRef();
        _sharedArrayBufferObject = nullptr;
    }
}

} // namespace cc::bindings

namespace cc {
// Keep the existing binding entry points, but implement VM projections only
// in bindings. The erased owners hold non-RefCounted actors, never Nodes.
se::Object *RenderDrawInfo::getAttrSharedBufferForJS() const {
    using Actor = bindings::NativeMemorySharedToScriptActor;
    if (!_attrSharedBufferActor) _attrSharedBufferActor = {new Actor(), [](void *actor) { delete static_cast<Actor *>(actor); }};
    auto *actor = static_cast<Actor *>(_attrSharedBufferActor.get());
    if (!actor->getSharedArrayBufferObject()) actor->initialize(&_drawInfoAttrs, sizeof(_drawInfoAttrs));
    return actor->getSharedArrayBufferObject();
}

se::Object *RenderEntity::getEntitySharedBufferForJS() const {
    using Actor = bindings::NativeMemorySharedToScriptActor;
    if (!_entitySharedBufferActor) _entitySharedBufferActor = {new Actor(), [](void *actor) { delete static_cast<Actor *>(actor); }};
    auto *actor = static_cast<Actor *>(_entitySharedBufferActor.get());
    if (!actor->getSharedArrayBufferObject()) actor->initialize(&_entityAttrLayout, sizeof(_entityAttrLayout));
    return actor->getSharedArrayBufferObject();
}
} // namespace cc
