/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/assets/Prefab.h"

#include "base/memory/Memory.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {
Prefab::Prefab() = default;
Prefab::~Prefab() {
    clearNativeCache();
    setData(nullptr);
}

void Prefab::clearNativeCache() {
    auto *previous = _nativeCache;
    _nativeCache = nullptr;
    if (previous) {
        previous->destroyImmediate();
        previous->release();
    }
}

bool Prefab::compileCreateFunction() {
    if (!isObjectValid(this)) return false;
    const bool retained = getRefCount() != 0;
    if (retained) addRef();
    bool compiled = false;
    try {
        NodeCloneContext context;
        if (auto *snapshot = context.capture(_data)) {
            clearNativeCache();
            _nativeCache = snapshot;
            compiled = true;
        }
    } catch (...) {
        if (retained) release();
        throw;
    }
    if (retained) release();
    return compiled;
}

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
        const bool cached = !context.hasAdapter() &&
                            (_optimizationPolicy == OptimizationPolicy::MULTI_INSTANCE ||
                             (_optimizationPolicy != OptimizationPolicy::SINGLE_INSTANCE && _instantiatedTimes + 1 >= 3));
        if (_data && isObjectValid(_data) && (!cached || _nativeCache || compileCreateFunction())) {
            result = context.clone(cached ? _nativeCache : _data);
        }
        if (result) ++_instantiatedTimes;
    } catch (...) {
        if (retained) release();
        throw;
    }
    if (retained) release();
    return result;
}

bool Prefab::onPreDestroy() {
    clearNativeCache();
    setData(nullptr);
    return Super::onPreDestroy();
}

void Prefab::destruct() {
    clearNativeCache();
    setData(nullptr);
    _instantiatedTimes = 0.0;
    Super::destruct();
}
} // namespace cc
