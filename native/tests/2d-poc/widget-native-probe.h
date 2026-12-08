// Test-host implementation only. No product binding or script implementation
// participates in the operation interval between the coverage checkpoints.
#pragma once
#if defined(CC_NATIVE_WIDGET_PROBE)
    #include "2d/framework/Widget.h"
    #include "core/scene-graph/Scene.h"

namespace component_perf {
static uint32_t shellNodesCreated, shellNodesDestroyed;
static cc::Scene* shellScenePeer; // Map key only, never dereferenced after creation.
class ShellProbeNode final : public cc::Node {
public:
    explicit ShellProbeNode(const char* name, bool trackLifetime = true) : ExactObjectClass(CLASS), cc::Node(name), _trackLifetime(trackLifetime) {
        if (_trackLifetime) ++shellNodesCreated;
    }
    ~ShellProbeNode() override {
        if (_trackLifetime) ++shellNodesDestroyed;
    }

protected:
    cc::Node* createCloneInstance() const override {
        auto* node = new ShellProbeNode("", false);
        node->addRef();
        return node;
    }

private:
    inline static CloneClass CLASS{};
    // Lifetime assertions track the original diagnostic graph, not its copies.
    bool _trackLifetime;
};
static bool nativeNodeShellProbe(se::State& state) {
    // Call the C++ operation directly, without a script hierarchy API scope.
    // This diagnostic host route exercises native-origin error delivery.
    if (state.args().size() == 3 && state.args()[0].isString() && state.args()[0].toString() == "add") {
        cc::Node* parent = nullptr;
        cc::Node* child = nullptr;
        if (!sevalue_to_native(state.args()[1], &parent) || !parent || !sevalue_to_native(state.args()[2], &child) || !child) return false;
        parent->addChild(child);
        state.rval().setUint32(static_cast<uint32_t>(parent->getChildren().size()));
        return true;
    }
    if (state.args().size() != 1) return false;
    if (state.args()[0].isString() && state.args()[0].toString() == "scene") {
        auto* scene = new cc::Scene("native shell scene");
        scene->addRef();
        shellScenePeer = scene;
        scene->addChild(new ShellProbeNode("native scene child"));
        const bool ok = native_ptr_to_seval(static_cast<cc::Scene*>(scene), &state.rval());
        scene->release();
        return ok;
    }
    if (!state.args()[0].isBoolean()) return false;
    if (!state.args()[0].toBoolean()) {
        se::HandleObject result(se::Object::createPlainObject());
        result->setProperty("created", se::Value(shellNodesCreated));
        result->setProperty("destroyed", se::Value(shellNodesDestroyed));
        result->setProperty("scenePeerAlive", se::Value(shellScenePeer && se::NativePtrToObjectMap::findFirst(shellScenePeer)));
        state.rval().setObject(result);
        return true;
    }
    auto* root = new ShellProbeNode("native shell root");
    root->addRef();
    auto* middle = new ShellProbeNode("native shell middle");
    root->addChild(middle);
    auto* leaf = new ShellProbeNode("native shell leaf");
    middle->addChild(leaf);
    leaf->setPosition(14, 25, 6);
    leaf->setScale(-2, .5F, 3);
    const bool ok = native_ptr_to_seval(static_cast<cc::Node*>(root), &state.rval());
    root->release();
    return ok;
}
SE_BIND_FUNC(nativeNodeShellProbe)
} // namespace component_perf
#endif
