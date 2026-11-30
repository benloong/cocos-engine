/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/assets/Prefab.h"

#include "base/memory/Memory.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {
Prefab::Prefab() = default;
Prefab::~Prefab() { setData(nullptr); }

void Prefab::setData(Node *data) {
    if (_data == data) return;
    if (data) data->addRef();
    auto *previous = _data;
    _data = data;
    if (_dataChanged) _dataChanged(this);
    if (previous) previous->release();
}

bool Prefab::validate() const { return _data != nullptr; }

void Prefab::initDefault(const ccstd::optional<ccstd::string> &uuid) {
    Super::initDefault(uuid);
    setData(ccnew Node("(Missing Node)"));
}

Node *Prefab::instantiate() {
    NodeCloneContext context;
    return instantiate(context);
}

Node *Prefab::instantiate(NodeCloneContext &context) {
    if (!isObjectValid(this)) return nullptr;
    // Native callers may use a stack Asset. Retain only an existing heap
    // ownership claim across script constructors and reentrant callbacks.
    const bool retained = getRefCount() != 0;
    if (retained) addRef();
    Node *result = nullptr;
    try {
        result = context.clone(_data);
        if (result) ++_instantiatedTimes;
    } catch (...) {
        if (retained) release();
        throw;
    }
    if (retained) release();
    return result;
}

bool Prefab::onPreDestroy() {
    setData(nullptr);
    return Super::onPreDestroy();
}

void Prefab::destruct() {
    setData(nullptr);
    _instantiatedTimes = 0.0;
    Super::destruct();
}
} // namespace cc
