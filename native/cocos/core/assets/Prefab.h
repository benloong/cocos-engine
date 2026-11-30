/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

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

#ifndef SWIG
    struct Cache;
    using CacheCleanup = void (*)(void *) noexcept;
    // Each successful result transfers one reference to its caller. A fresh
    // context supplies the optional script adapter and graph-copy transaction.
    Node *instantiate();
    Node *instantiate(NodeCloneContext &context);
    // Internal native graph cache. Script metadata plans remain binding-private.
    bool compileCreateFunction();
    // Takes metadata ownership on every outcome, including capture failure.
    bool compileCreateFunction(NodeCloneContext &capture, void *metadata, CacheCleanup cleanup);
    Cache *retainCache() const;
    static Cache *createCache(void *metadata, CacheCleanup cleanup);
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
    bool onPreDestroy() override;

private:
    void clearNativeCache();
    Node *_data{nullptr};
#ifndef SWIG
    Cache *_nativeCache{nullptr};
#endif
    OptimizationPolicy _optimizationPolicy{OptimizationPolicy::AUTO};
    bool _persistent{false};
    double _instantiatedTimes{0.0};
#ifndef SWIG
    inline static DataChangedCallback _dataChanged{nullptr};
#endif

    CC_DISALLOW_COPY_MOVE_ASSIGN(Prefab);
};
} // namespace cc
