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
    // Each successful result transfers one reference to its caller. A fresh
    // context supplies the optional script adapter and graph-copy transaction.
    Node *instantiate();
    Node *instantiate(NodeCloneContext &context);
    double getInstantiationCount() const { return _instantiatedTimes; }
#endif

protected:
    bool onPreDestroy() override;

private:
    Node *_data{nullptr};
    OptimizationPolicy _optimizationPolicy{OptimizationPolicy::AUTO};
    bool _persistent{false};
    double _instantiatedTimes{0.0};

    CC_DISALLOW_COPY_MOVE_ASSIGN(Prefab);
};
} // namespace cc
