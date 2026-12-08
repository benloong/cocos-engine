/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <vector>
#include "core/assets/Asset.h"

namespace cc {
class NodeCloneContext;

class Prefab final : public Asset {
public:
    using Super = Asset;
    using Super::initDefault;
    enum class OptimizationPolicy { AUTO,
                                    SINGLE_INSTANCE,
                                    MULTI_INSTANCE };

    Prefab();
    ~Prefab() override;

    Node *getData() const { return _data; }
    void setData(Node *data);
    OptimizationPolicy getOptimizationPolicy() const { return _optimizationPolicy; }
    void setOptimizationPolicy(OptimizationPolicy value) { _optimizationPolicy = value; }
    bool isPersistent() const { return _persistent; }
    void setPersistent(bool value) { _persistent = value; }

    void initDefault(const ccstd::optional<ccstd::string> &uuid) override;
    bool validate() const override;
    void destruct() override;
    // Cache the template for subsequent instantiations.
    bool compileCreateFunction();

#ifndef SWIG
    struct Cache;
    using InstantiateOperation = Node *(*)(Prefab *, NodeCloneContext &);
    struct ScriptRuntime {
        Node *(*run)(Prefab *, NodeCloneContext &, InstantiateOperation);
        bool (*compile)(Prefab *, bool &handled);
        Node *(*clone)(Node *, NodeCloneContext &, bool &handled);
        bool (*prepare)(Node *){nullptr};
        bool (*assemble)(Node *){nullptr};
    };
    static void setScriptRuntime(const ScriptRuntime *runtime) { _scriptRuntime = runtime; }
    static const ScriptRuntime *getScriptRuntime() { return _scriptRuntime; }
    using CacheCleanup = void (*)(void *) noexcept;
    using CacheInstantiate = Node *(*)(Cache *, NodeCloneContext &);
    using CacheOwnershipChanged = void (*)(void *, bool);
    enum class CacheNativeField { NONE,
                                  NODE_ACTIVE,
                                  NODE_STATIC,
                                  NODE_LAYER,
                                  NODE_SKEW_TYPE,
                                  NODE_SKEW_X,
                                  NODE_SKEW_Y,
                                  COMPONENT_ENABLED,
                                  COMPONENT_FLAGS,
                                  NODE_POSITION_X,
                                  NODE_POSITION_Y,
                                  NODE_POSITION_Z,
                                  NODE_ROTATION_X,
                                  NODE_ROTATION_Y,
                                  NODE_ROTATION_Z,
                                  NODE_ROTATION_W,
                                  NODE_SCALE_X,
                                  NODE_SCALE_Y,
                                  NODE_SCALE_Z };
    // A field is prepared before its dependencies are constructed. Each
    // member is then assigned after its referenced object has been filled.
    // Cycles resolve to an already constructed, possibly unfinished object.
    struct CacheField {
        struct Member {
            CacheNativeField native{CacheNativeField::NONE};
            double scalar{0};
        };
        std::vector<uint32_t> references;
        CacheNativeField native{CacheNativeField::NONE};
        double scalar{0};
        // Value-type patches preserve their prepared receiver and assign
        // each member at its original position in the instruction stream.
        std::vector<Member> members;
    };
    struct CacheObject {
        std::vector<CacheField> fields;
    };
    using CacheProgram = std::vector<CacheObject>;
    static constexpr uint32_t NO_CACHE_REFERENCE = UINT32_MAX;
    class CacheContext final {
    public:
        ~CacheContext() = default;
        // Native identities come from the actual constructor. Each mapped
        // heap object already has an ownership claim; zero-count stack
        // objects must never be converted into transaction-owned objects.
        bool bind(uint32_t index, CCObject *object);
        CCObject *resolve(uint32_t index) const;
        CacheContext(const CacheContext &) = delete;
        CacheContext &operator=(const CacheContext &) = delete;

    private:
        friend class Prefab;
        CacheContext(NodeCloneContext &graph, size_t size);
        NodeCloneContext &_graph;
        size_t _first;
        size_t _size;
    };
    struct CacheAdapter {
        void *data;
        bool (*construct)(void *, uint32_t, CacheContext &);
        bool (*prepare)(void *, uint32_t, uint32_t);
        bool (*assign)(void *, uint32_t, uint32_t, uint32_t);
        // Adapters check observable property overrides and projection state
        // before the core writes a scalar to the actual native instance.
        bool (*canWriteNative)(void *, uint32_t, uint32_t, CacheNativeField, const CacheContext &){nullptr};
        // A native setter may invoke user callbacks. Let its adapter stop the
        // instruction stream when such a callback raised a script exception.
        bool (*afterNativeWrite)(void *){nullptr};
    };
    // Each successful result transfers one reference to its caller. A fresh
    // context supplies the optional script adapter and graph-copy transaction.
    Node *instantiate();
    Node *instantiate(NodeCloneContext &context);
    // Takes metadata ownership on every outcome, including capture failure.
    bool compileCreateFunction(NodeCloneContext &capture, void *metadata, CacheCleanup cleanup);
    Cache *retainCache() const;
    Cache *getCache() const { return _nativeCache; }
    void setCache(Cache *cache, bool scriptOwned = false);
    bool isCacheScriptOwned() const { return _scriptCache; }
    static Cache *createCache(void *metadata, CacheCleanup cleanup, CacheProgram program = {},
                              CacheInstantiate instantiate = nullptr, CacheOwnershipChanged ownershipChanged = nullptr);
    static size_t getCacheOwnerCount(const Cache *cache);
    static Prefab *getCacheOwner(const Cache *cache, size_t index);
    static size_t getCacheExternalReferenceCount(const Cache *cache);
    static void clearCacheOwners(Cache *cache);
    using CacheAccessCallback = void (*)(Prefab *);
    static void setCacheAccessCallback(CacheAccessCallback callback) { _cacheAccess = callback; }
    // Metadata remains adapter-owned; execution order and in-flight ownership
    // belong to the native cache, without requiring a script VM.
    static bool executeCache(Cache *cache, const CacheAdapter &adapter, NodeCloneContext *graph = nullptr);
    static void retainCache(Cache *cache);
    static size_t getCacheReferenceCount(const Cache *cache);
    static void releaseCache(Cache *cache);
    // A reused root remains caller-owned and must be inactive in hierarchy.
    static Node *instantiateCache(Cache *cache, NodeCloneContext &context, Node *rootToRedirect = nullptr);
    double getInstantiationCount() const { return _instantiatedTimes; }
    void setInstantiationCount(double value) { _instantiatedTimes = value; }
    using DataChangedCallback = void (*)(Prefab *);
    static void setDataChangedCallback(DataChangedCallback callback) { _dataChanged = callback; }
#endif

protected:
#ifndef SWIG
    CC_DECLARE_OBJECT_CLASS(Prefab)
#endif
    bool onPreDestroy() override;

private:
    void clearNativeCache();
#ifndef SWIG
    Node *instantiateGraph(NodeCloneContext &context);
    static Node *finishScriptClone(Node *result, NodeCloneContext &context, bool assemble);
    static bool writeCacheField(const CacheContext &context, uint32_t index, CacheNativeField field, double scalar);
#endif
    Node *_data{nullptr};
#ifndef SWIG
    Cache *_nativeCache{nullptr};
    bool _scriptCache{false};
    inline static const ScriptRuntime *_scriptRuntime{nullptr};
#endif
    OptimizationPolicy _optimizationPolicy{OptimizationPolicy::AUTO};
    bool _persistent{false};
    double _instantiatedTimes{0.0};
#ifndef SWIG
    inline static DataChangedCallback _dataChanged{nullptr};
    inline static CacheAccessCallback _cacheAccess{nullptr};
#endif

    CC_DISALLOW_COPY_MOVE_ASSIGN(Prefab);
};
} // namespace cc
