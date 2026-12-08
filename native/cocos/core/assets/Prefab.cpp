/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/assets/Prefab.h"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <utility>

#include "base/Log.h"
#include "base/memory/Memory.h"
#include "core/assets/PrefabCacheClaim.h"
#include "core/component/Component.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeCloneProgram.h"
#include "core/scene-graph/NodeScriptTransformState.h"

namespace cc {
CC_DEFINE_OBJECT_CLASS(Prefab, Asset);
struct Prefab::Cache {
    Node *root;
    void *metadata{nullptr};
    CacheCleanup cleanup{nullptr};
    size_t references{1};
    NodeCloneContext::Patches patches;
    CacheProgram program;
    CacheInstantiate instantiate{nullptr};
    std::vector<Prefab *> owners;
    CacheOwnershipChanged ownershipChanged{nullptr};
    void notifyOwnership() const {
        if (!ownershipChanged) return;
        const bool pinned = references - owners.size() > 1 ||
                            std::any_of(owners.begin(), owners.end(), [](const Prefab *owner) { return !owner->isCacheScriptOwned(); });
        ownershipChanged(metadata, pinned);
    }
    ~Cache() {
        if (cleanup) cleanup(metadata);
        if (root) {
            root->destroyImmediate();
            root->release();
        }
    }
};

namespace {
struct PendingMetadata {
    void *data;
    Prefab::CacheCleanup cleanup;
    ~PendingMetadata() {
        if (cleanup) cleanup(data);
    }
};
} // namespace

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
        if (cache) cache->notifyOwnership();
        return;
    }
    if (cache) {
        cache->owners.push_back(this);
        ++cache->references;
    }
    auto *previous = _nativeCache;
    _nativeCache = cache;
    _scriptCache = cache && scriptOwned;
    if (cache) cache->notifyOwnership();
    if (previous) {
        auto &owners = previous->owners;
        owners.erase(std::find(owners.begin(), owners.end(), this));
        releaseCache(previous);
    }
}

size_t Prefab::getCacheOwnerCount(const Cache *cache) {
    if (!cache) return 0;
    if (_cacheAccess && cache->ownershipChanged) {
        auto *current = const_cast<Cache *>(cache);
        retainCache(current);
        PrefabCacheClaim claim{current};
        for (size_t index = 0; index < cache->owners.size();) {
            auto *owner = cache->owners[index];
            _cacheAccess(owner);
            if (index < cache->owners.size() && cache->owners[index] == owner) ++index;
        }
        return cache->owners.size();
    }
    return cache->owners.size();
}
Prefab *Prefab::getCacheOwner(const Cache *cache, size_t index) { return cache && index < cache->owners.size() ? cache->owners[index] : nullptr; }
size_t Prefab::getCacheExternalReferenceCount(const Cache *cache) { return cache ? cache->references - cache->owners.size() : 0; }
void Prefab::clearCacheOwners(Cache *cache) {
    if (!cache) return;
    retainCache(cache);
    PrefabCacheClaim claim{cache};
    while (!cache->owners.empty()) cache->owners.back()->setCache(nullptr);
}

Prefab::Cache *Prefab::createCache(void *metadata, CacheCleanup cleanup, CacheProgram program,
                                  CacheInstantiate instantiate, CacheOwnershipChanged ownershipChanged) {
    PendingMetadata pending{metadata, cleanup};
    auto *cache = new Cache{nullptr, metadata, cleanup, 1, {}, std::move(program), instantiate, {}, ownershipChanged};
    pending.cleanup = nullptr;
    return cache;
}

Prefab::CacheContext::CacheContext(NodeCloneContext &graph, size_t size)
: _graph(graph), _first(graph.reserveInstances(size)), _size(size) {}

bool Prefab::CacheContext::bind(uint32_t index, CCObject *object) {
    return index < _size && _graph.bindInstance(_first + index, object, true);
}

CCObject *Prefab::CacheContext::resolve(uint32_t index) const {
    return index < _size ? _graph.resolveInstance(_first + index) : nullptr;
}

bool Prefab::writeCacheField(const CacheContext &context, uint32_t index, CacheNativeField field, double scalar) {
    auto *instance = context.resolve(index);
    if (field >= CacheNativeField::NODE_POSITION_X && field <= CacheNativeField::NODE_SCALE_Z) {
        auto *node = cc::CCObject::cast<Node>(instance);
        if (!node) return false;
        const auto coordinate = static_cast<uint32_t>(field) - static_cast<uint32_t>(CacheNativeField::NODE_POSITION_X);
        // Match the double-precision script view. Batch creation commits this
        // mirror to the float transform at the existing synchronization point.
        node->getScriptTransformState()->values[coordinate] = scalar;
    } else if ((field == CacheNativeField::NODE_LAYER || field == CacheNativeField::NODE_SKEW_TYPE || field == CacheNativeField::COMPONENT_FLAGS) &&
               (!std::isfinite(scalar) || scalar < 0 || scalar > UINT32_MAX || std::trunc(scalar) != scalar))
        return false;
    else if (field == CacheNativeField::COMPONENT_ENABLED || field == CacheNativeField::COMPONENT_FLAGS) {
        auto *component = cc::CCObject::cast<Component>(instance);
        if (!component) return false;
        if (field == CacheNativeField::COMPONENT_ENABLED)
            component->setEnabled(scalar != 0);
        else
            component->setObjectFlags(static_cast<uint32_t>(scalar));
    } else {
        auto *node = cc::CCObject::cast<Node>(instance);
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

bool Prefab::executeCache(Cache *cache, const CacheAdapter &adapter, NodeCloneContext *graph) {
    if (!cache || cache->program.empty() || !adapter.construct || !adapter.prepare || !adapter.assign) return false;
    // A callback may release its owner's last external cache claim.
    retainCache(cache);
    PrefabCacheClaim claim{cache};
    const auto &program = cache->program;
    NodeCloneContext local;
    CacheContext instances(graph ? *graph : local, program.size());
    struct Execution {
        const CacheProgram &program;
        const CacheAdapter &adapter;
        CacheContext &instances;
    } execution{program, adapter, instances};
    const NodeCloneProgram::Schema schema{
        &execution, program.size(),
        [](void *data, uint32_t object) { return static_cast<Execution *>(data)->program[object].fields.size(); },
        [](void *data, uint32_t object, uint32_t field) { return static_cast<Execution *>(data)->program[object].fields[field].references.size(); },
        [](void *data, uint32_t object, uint32_t field, uint32_t member) { return static_cast<Execution *>(data)->program[object].fields[field].references[member]; }};
    const NodeCloneProgram::Adapter operations{
        &execution,
        [](void *data, uint32_t object) {
            auto &execution = *static_cast<Execution *>(data);
            return execution.adapter.construct(execution.adapter.data, object, execution.instances);
        },
        [](void *data, uint32_t object, uint32_t field) {
            const auto &adapter = static_cast<Execution *>(data)->adapter;
            return adapter.prepare(adapter.data, object, field);
        },
        [](void *data, uint32_t object, uint32_t index, uint32_t member) {
            auto &execution = *static_cast<Execution *>(data);
            const auto &adapter = execution.adapter;
            const auto &instruction = execution.program[object].fields[index];
            const auto &references = instruction.references;
            const auto field = instruction.members.empty() ? instruction.native : instruction.members.size() == references.size() ? instruction.members[member].native
                                                                                                                                  : CacheNativeField::NONE;
            const auto scalar = instruction.members.empty() ? instruction.scalar : instruction.members.size() == references.size() ? instruction.members[member].scalar
                                                                                                                                   : 0;
            const bool native = references[member] == NO_CACHE_REFERENCE && field != CacheNativeField::NONE && adapter.canWriteNative &&
                                adapter.canWriteNative(adapter.data, object, index, field, execution.instances) &&
                                writeCacheField(execution.instances, object, field, scalar);
            if (native) return !adapter.afterNativeWrite || adapter.afterNativeWrite(adapter.data);
            return adapter.assign(adapter.data, object, index, member);
        }};
    return NodeCloneProgram::execute(schema, operations);
}

void Prefab::retainCache(Cache *cache) {
    if (cache) {
        ++cache->references;
        cache->notifyOwnership();
    }
}

size_t Prefab::getCacheReferenceCount(const Cache *cache) {
    return cache ? cache->references : 0;
}

void Prefab::releaseCache(Cache *cache) {
    if (!cache) return;
    if (--cache->references == 0) delete cache;
    else cache->notifyOwnership();
}

Node *Prefab::instantiateCache(Cache *cache, NodeCloneContext &context, Node *rootToRedirect) {
    if (!cache || (!cache->root && (!cache->instantiate || context.hasAdapter() || rootToRedirect || context._used))) return nullptr;
    retainCache(cache);
    PrefabCacheClaim claim{cache};
    struct RestoreContext {
        NodeCloneContext &context;
        void *metadata;
        const NodeCloneContext::Patches *patches;
        ~RestoreContext() {
            context._snapshotMetadata = metadata;
            context._patches = patches;
        }
    } restore{context, context._snapshotMetadata, context._patches};
    context._snapshotMetadata = cache->metadata;
    context._patches = &cache->patches;
    if (cache->root) return context.cloneGraph(cache->root, false, true, rootToRedirect);

    context._used = true;
    return finishScriptClone(cache->instantiate(cache, context), context, true);
}

Node *Prefab::finishScriptClone(Node *result, NodeCloneContext &context, bool assemble) {
    if (!result) return nullptr;
    IntrusivePtr<Node> owned;
    if (result->getRefCount()) owned.swap(&result);
    auto *node = owned ? owned.get() : result;
    if (assemble && _scriptRuntime && _scriptRuntime->assemble) {
        // Keep the cache result in the rollback set before its shell restores
        // staged links. The adapter may fail before the graph can be traversed.
        if (!owned || !isObjectValid(node, true)) return nullptr;
        if (!context.containsInstance(node) && !context.bindInstance(context.reserveInstances(1), node, true)) return nullptr;
        context._preparedNodes.push_back(node);
        if (!_scriptRuntime->assemble(node)) return nullptr;
        context._preparedNodes.pop_back();
    }
    if (!context.prepareResult(node, _scriptRuntime ? _scriptRuntime->prepare : nullptr)) return nullptr;
    node->onBatchCreated(false);
    context._committed = true;
    if (owned) owned.swap(&result);
    return result;
}

bool Prefab::compileCreateFunction() {
    if (!isObjectValid(this)) return false;
    if (_scriptRuntime && _scriptRuntime->compile) {
        IntrusivePtr<Prefab> owner(getRefCount() ? this : nullptr);
        bool handled = false;
        const bool compiled = _scriptRuntime->compile(this, handled) && isObjectValid(this);
        if (handled) return compiled;
        NodeCloneContext capture;
        return compileCreateFunction(capture, nullptr, nullptr);
    }
    NodeCloneContext capture;
    return compileCreateFunction(capture, nullptr, nullptr);
}

bool Prefab::compileCreateFunction(NodeCloneContext &capture, void *metadata, CacheCleanup cleanup) {
    if (!isObjectValid(this)) {
        if (cleanup) cleanup(metadata);
        return false;
    }
    IntrusivePtr<Prefab> owner(getRefCount() ? this : nullptr);
    PrefabCacheClaim next{createCache(metadata, cleanup)};
    next.cache->root = capture.capture(_data);
    if (!next.cache->root) return false;
    if (!isObjectValid(this)) {
        IntrusivePtr<Node> snapshot;
        snapshot.swap(&next.cache->root);
        snapshot->destroyImmediate();
        return false;
    }
    next.cache->patches.swap(capture._capturedPatches);
    setCache(next.cache);
    return true;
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
    IntrusivePtr<Prefab> owner(getRefCount() ? this : nullptr);
    const auto operation = [](Prefab *prefab, NodeCloneContext &graph) { return prefab->instantiateGraph(graph); };
    auto *result = _scriptRuntime && _scriptRuntime->run && !context.hasAdapter() ? _scriptRuntime->run(this, context, operation) : operation(this, context);
    if (result) ++_instantiatedTimes;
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
        if (handled) {
            if (context._used) return result;
            context._used = true;
            return finishScriptClone(result, context, false);
        }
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
