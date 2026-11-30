/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/assets/Prefab.h"
#include <utility>

#include "base/memory/Memory.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {
struct Prefab::Cache {
    Node *root;
    void *metadata;
    CacheCleanup cleanup;
    size_t references{1};
    NodeCloneContext::Patches patches;
    ~Cache() {
        if (cleanup) cleanup(metadata);
        if (root) {
            root->destroyImmediate();
            root->release();
        }
    }
};

Prefab::Prefab() = default;
Prefab::~Prefab() {
    clearNativeCache();
    setData(nullptr);
}

void Prefab::clearNativeCache() {
    auto *previous = _nativeCache;
    _nativeCache = nullptr;
    releaseCache(previous);
}

Prefab::Cache *Prefab::retainCache() const {
    retainCache(_nativeCache);
    return _nativeCache;
}

Prefab::Cache *Prefab::createCache(void *metadata, CacheCleanup cleanup) {
    try {
        return new Cache{nullptr, metadata, cleanup};
    } catch (...) {
        if (cleanup) cleanup(metadata);
        throw;
    }
}

void Prefab::retainCache(Cache *cache) {
    if (cache) ++cache->references;
}

size_t Prefab::getCacheReferenceCount(const Cache *cache) {
    return cache ? cache->references : 0;
}

void Prefab::releaseCache(Cache *cache) {
    if (cache && --cache->references == 0) delete cache;
}

Node *Prefab::instantiateCache(Cache *cache, NodeCloneContext &context, Node *rootToRedirect) {
    if (!cache || !cache->root) return nullptr;
    ++cache->references;
    auto *previous = context._snapshotMetadata;
    auto *previousPatches = context._patches;
    context._snapshotMetadata = cache->metadata;
    context._patches = &cache->patches;
    Node *result;
    try {
        result = context.cloneGraph(cache->root, false, true, rootToRedirect);
    } catch (...) {
        context._snapshotMetadata = previous;
        context._patches = previousPatches;
        releaseCache(cache);
        throw;
    }
    context._snapshotMetadata = previous;
    context._patches = previousPatches;
    releaseCache(cache);
    return result;
}

bool Prefab::compileCreateFunction() {
    NodeCloneContext capture;
    return compileCreateFunction(capture, nullptr, nullptr);
}

bool Prefab::compileCreateFunction(NodeCloneContext &capture, void *metadata, CacheCleanup cleanup) {
    if (!isObjectValid(this)) {
        if (cleanup) cleanup(metadata);
        return false;
    }
    const bool retained = getRefCount() != 0;
    if (retained) addRef();
    bool compiled = false;
    Node *snapshot = nullptr;
    try {
        snapshot = capture.capture(_data);
        if (snapshot && isObjectValid(this)) {
            auto *next = new Cache{snapshot, metadata, cleanup, 1, std::move(capture._capturedPatches)};
            snapshot = nullptr;
            cleanup = nullptr;
            auto *previous = _nativeCache;
            _nativeCache = next;
            releaseCache(previous);
            compiled = true;
        }
    } catch (...) {
        if (snapshot) {
            snapshot->destroyImmediate();
            snapshot->release();
        }
        if (cleanup) cleanup(metadata);
        if (retained) release();
        throw;
    }
    if (snapshot) {
        snapshot->destroyImmediate();
        snapshot->release();
    }
    if (cleanup) cleanup(metadata);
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
        const bool cached = _optimizationPolicy == OptimizationPolicy::MULTI_INSTANCE ||
                            (_optimizationPolicy != OptimizationPolicy::SINGLE_INSTANCE && _instantiatedTimes + 1 >= 3);
        if (_data && isObjectValid(_data)) {
            const bool ready = !cached || _nativeCache || context.hasAdapter() || compileCreateFunction();
            if (ready) result = cached && _nativeCache ? instantiateCache(_nativeCache, context) : context.clone(_data);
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
