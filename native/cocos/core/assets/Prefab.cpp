/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/assets/Prefab.h"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <utility>

#include "base/Log.h"
#include "base/memory/Memory.h"
#include "core/component/Component.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeScriptTransformState.h"

namespace cc {
struct Prefab::Cache {
    Node *root;
    void *metadata;
    CacheCleanup cleanup;
    size_t references{1};
    NodeCloneContext::Patches patches;
    CacheProgram program;
    CacheInstantiate instantiate{nullptr};
    std::vector<Prefab *> owners;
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
    setCache(nullptr);
}

Prefab::Cache *Prefab::retainCache() const {
    if (_cacheAccess) _cacheAccess(const_cast<Prefab *>(this));
    retainCache(_nativeCache);
    return _nativeCache;
}

void Prefab::setCache(Cache *cache, bool scriptOwned) {
    if (cache && !isObjectValid(this)) return;
    if (_nativeCache == cache) {
        _scriptCache = cache && scriptOwned;
        return;
    }
    if (cache) {
        cache->owners.push_back(this);
        retainCache(cache);
    }
    auto *previous = _nativeCache;
    _nativeCache = cache;
    _scriptCache = cache && scriptOwned;
    if (previous) {
        auto &owners = previous->owners;
        owners.erase(std::find(owners.begin(), owners.end(), this));
        releaseCache(previous);
    }
}

size_t Prefab::getCacheOwnerCount(const Cache *cache) { return cache ? cache->owners.size() : 0; }
Prefab *Prefab::getCacheOwner(const Cache *cache, size_t index) { return cache && index < cache->owners.size() ? cache->owners[index] : nullptr; }
size_t Prefab::getCacheExternalReferenceCount(const Cache *cache) { return cache ? cache->references - cache->owners.size() : 0; }
void Prefab::clearCacheOwners(Cache *cache) {
    if (!cache) return;
    retainCache(cache);
    while (!cache->owners.empty()) cache->owners.back()->setCache(nullptr);
    releaseCache(cache);
}

Prefab::Cache *Prefab::createCache(void *metadata, CacheCleanup cleanup, CacheProgram program, CacheInstantiate instantiate) {
    try {
        return new Cache{nullptr, metadata, cleanup, 1, {}, std::move(program), instantiate};
    } catch (...) {
        if (cleanup) cleanup(metadata);
        throw;
    }
}

Prefab::CacheContext::~CacheContext() {
    for (auto it = _instances.rbegin(); it != _instances.rend(); ++it) {
        if (*it) (*it)->release();
    }
}

bool Prefab::CacheContext::bind(uint32_t index, CCObject *object) {
    if (index >= _instances.size() || (object && !object->getRefCount())) return false;
    auto *&current = _instances[index];
    if (current) return current == object;
    current = object;
    if (object) object->addRef();
    return true;
}

CCObject *Prefab::CacheContext::resolve(uint32_t index) const {
    return index < _instances.size() ? _instances[index] : nullptr;
}

bool Prefab::writeCacheField(const CacheContext &context, uint32_t index, CacheNativeField field, double scalar) {
    auto *instance = context.resolve(index);
    if (field >= CacheNativeField::NODE_POSITION_X && field <= CacheNativeField::NODE_SCALE_Z) {
        auto *node = dynamic_cast<Node *>(instance);
        if (!node) return false;
        const auto coordinate = static_cast<uint32_t>(field) - static_cast<uint32_t>(CacheNativeField::NODE_POSITION_X);
        // Match the double-precision script view. Batch creation commits this
        // mirror to the float transform at the existing synchronization point.
        node->getScriptTransformState()->values[coordinate] = scalar;
    } else if ((field == CacheNativeField::NODE_LAYER || field == CacheNativeField::NODE_SKEW_TYPE || field == CacheNativeField::COMPONENT_FLAGS) &&
               (!std::isfinite(scalar) || scalar < 0 || scalar > UINT32_MAX || std::trunc(scalar) != scalar))
        return false;
    else if (field == CacheNativeField::COMPONENT_ENABLED || field == CacheNativeField::COMPONENT_FLAGS) {
        auto *component = dynamic_cast<Component *>(instance);
        if (!component) return false;
        if (field == CacheNativeField::COMPONENT_ENABLED)
            component->setEnabled(scalar != 0);
        else
            component->setObjectFlags(static_cast<uint32_t>(scalar));
    } else {
        auto *node = dynamic_cast<Node *>(instance);
        if (!node) return false;
        switch (field) {
            case CacheNativeField::NODE_ACTIVE: node->_active = scalar != 0; break;
            case CacheNativeField::NODE_STATIC: node->_isStatic = scalar != 0; break;
            case CacheNativeField::NODE_LAYER: node->_layer = static_cast<uint32_t>(scalar); break;
            case CacheNativeField::NODE_SKEW_TYPE: node->_skewType = static_cast<uint8_t>(static_cast<uint32_t>(scalar)); break;
            case CacheNativeField::NODE_SKEW_X: node->_skewX = static_cast<float>(scalar); break;
            case CacheNativeField::NODE_SKEW_Y: node->_skewY = static_cast<float>(scalar); break;
            default: return false;
        }
    }
#if defined(RECORD_JSB_INVOKING)
    if (std::getenv("CC_NATIVE_FRAME_BASELINE")) CC_LOG_INFO("PREFAB_CACHE_WRITE %u", static_cast<unsigned>(field));
#endif
    return true;
}

bool Prefab::executeCache(Cache *cache, const CacheAdapter &adapter) {
    if (!cache || cache->program.empty() || !adapter.construct || !adapter.prepare || !adapter.assign) return false;
    // A callback may release its owner's last external cache claim.
    retainCache(cache);
    bool complete = false;
    try {
        const auto &program = cache->program;
        CacheContext instances(program.size());
        std::vector<bool> constructed(program.size(), false);
        struct Frame {
            uint32_t object;
            uint32_t field{0};
            uint32_t member{0};
            bool prepared{false};
        };
        std::vector<Frame> frames;
        const auto construct = [&](uint32_t index) {
            if (index >= program.size() || !adapter.construct(adapter.data, index, instances)) return false;
            constructed[index] = true;
            frames.push_back({index});
            return true;
        };
        complete = construct(0);
        while (complete && !frames.empty()) {
            auto &frame = frames.back();
            const auto &fields = program[frame.object].fields;
            if (frame.field == fields.size()) {
                frames.pop_back();
                continue;
            }
            if (!frame.prepared) {
                if (!adapter.prepare(adapter.data, frame.object, frame.field)) {
                    complete = false;
                    break;
                }
                frame.prepared = true;
            }
            const auto &instruction = fields[frame.field];
            const auto &references = instruction.references;
            if (frame.member >= references.size()) {
                complete = false;
                break;
            }
            const auto reference = references[frame.member];
            if (reference != NO_CACHE_REFERENCE) {
                if (reference >= constructed.size()) {
                    complete = false;
                    break;
                }
                if (!constructed[reference]) {
                    complete = construct(reference);
                    continue;
                }
            }
            const auto field = instruction.members.empty() ? instruction.native : instruction.members.size() == references.size() ? instruction.members[frame.member].native
                                                                                                                                  : CacheNativeField::NONE;
            const auto scalar = instruction.members.empty() ? instruction.scalar : instruction.members.size() == references.size() ? instruction.members[frame.member].scalar
                                                                                                                                   : 0;
            const bool native = reference == NO_CACHE_REFERENCE && field != CacheNativeField::NONE && adapter.canWriteNative &&
                                adapter.canWriteNative(adapter.data, frame.object, frame.field, field, instances) &&
                                writeCacheField(instances, frame.object, field, scalar);
            if (native && adapter.afterNativeWrite && !adapter.afterNativeWrite(adapter.data)) {
                complete = false;
                break;
            }
            if (!native && !adapter.assign(adapter.data, frame.object, frame.field, frame.member)) {
                complete = false;
                break;
            }
            if (++frame.member < references.size()) continue;
            ++frame.field;
            frame.member = 0;
            frame.prepared = false;
        }
    } catch (...) {
        releaseCache(cache);
        throw;
    }
    releaseCache(cache);
    return complete;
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
    if (!cache || (!cache->root && (!cache->instantiate || context.hasAdapter() || rootToRedirect || context._used))) return nullptr;
    ++cache->references;
    auto *previous = context._snapshotMetadata;
    auto *previousPatches = context._patches;
    context._snapshotMetadata = cache->metadata;
    context._patches = &cache->patches;
    Node *result = nullptr;
    try {
        if (cache->root)
            result = context.cloneGraph(cache->root, false, true, rootToRedirect);
        else {
            context._used = true;
            result = cache->instantiate(cache, context);
            if (result && !context.prepareResult(result, _scriptRuntime ? _scriptRuntime->prepare : nullptr)) {
                if (result->getRefCount()) result->release();
                result = nullptr;
            }
            if (result) {
                result->onBatchCreated(false);
                context._committed = true;
            }
        }
    } catch (...) {
        if (result && !cache->root) result->release();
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
    if (!isObjectValid(this)) return false;
    if (_scriptRuntime && _scriptRuntime->compile) {
        const bool retained = getRefCount() != 0;
        if (retained) addRef();
        bool handled = false, compiled;
        try {
            compiled = _scriptRuntime->compile(this, handled) && isObjectValid(this);
            if (!handled) {
                NodeCloneContext capture;
                compiled = compileCreateFunction(capture, nullptr, nullptr);
            }
        } catch (...) {
            if (retained) release();
            throw;
        }
        if (retained) release();
        return compiled;
    }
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
            try {
                setCache(next);
            } catch (...) {
                releaseCache(next);
                throw;
            }
            releaseCache(next);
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
    if (!isObjectValid(this) || context._used) return nullptr;
    // Native callers may use a stack Asset. Retain only an existing heap
    // ownership claim across script constructors and reentrant callbacks.
    const bool retained = getRefCount() != 0;
    if (retained) addRef();
    Node *result = nullptr;
    try {
        const auto operation = [](Prefab *prefab, NodeCloneContext &graph) { return prefab->instantiateGraph(graph); };
        result = _scriptRuntime && _scriptRuntime->run && !context.hasAdapter() ? _scriptRuntime->run(this, context, operation) : operation(this, context);
        if (result) ++_instantiatedTimes;
    } catch (...) {
        if (retained) release();
        throw;
    }
    if (retained) release();
    return result;
}

Node *Prefab::instantiateGraph(NodeCloneContext &context) {
    if (_cacheAccess) _cacheAccess(this);
    const bool cached = _optimizationPolicy == OptimizationPolicy::MULTI_INSTANCE ||
                        (_optimizationPolicy != OptimizationPolicy::SINGLE_INSTANCE && _instantiatedTimes + 1 >= 3);
    if (!_data || !isObjectValid(_data)) return nullptr;
    const bool ready = !cached || _nativeCache || context.hasAdapter() || compileCreateFunction();
    if (!ready) return nullptr;
    const bool adapted = context.hasAdapter() && _nativeCache && !_nativeCache->root;
    if (cached && _nativeCache && !adapted) return instantiateCache(_nativeCache, context);
    if (!context.hasAdapter() && _scriptRuntime && _scriptRuntime->clone) {
        bool handled = false;
        auto *result = _scriptRuntime->clone(_data, context, handled);
        if (handled) return result;
    }
    return context.clone(_data);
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
