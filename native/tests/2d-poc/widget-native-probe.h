// Test-host implementation only. No product binding or script implementation
// participates in the operation interval between the coverage checkpoints.
#pragma once
#if defined(CC_NATIVE_WIDGET_PROBE)
    #include "2d/framework/Widget.h"
    #include "core/scene-graph/Scene.h"

namespace component_perf {
struct WidgetNativeProbe {
    cc::Node* root{nullptr}; // One explicit caller reference, plus the scene owner.
    cc::Node* a{nullptr};
    cc::Node* b{nullptr};
    cc::Node* host{nullptr};
    cc::Widget* widget{nullptr};
};
static WidgetNativeProbe widgetNativeProbe;
static unsigned widgetOperationEntries;
static void countWidgetOperationEntry(v8::Isolate*) { ++widgetOperationEntries; }
static void releaseWidgetNativeProbe() {
    auto* root = widgetNativeProbe.root;
    widgetNativeProbe = {};
    if (root) root->release();
}
static cc::Node* addWidgetProbeNode(cc::Node* parent, const char* name) {
    auto* node = new cc::Node(name);
    node->addRef();
    parent->addChild(node);
    node->release();
    return node;
}
static bool runNativeWidgetOperations(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isNumber()) return false;
    const int operation = state.args()[0].toInt32();
    constexpr const char* names[]{"create", "activate", "offset", "size", "scale-anchor", "disable", "enable", "reparent", "target", "resize", "once", "destroy-component", "destroy-tree"};
    if (operation < 0 || operation >= 13 || (operation == 0 ? widgetNativeProbe.root != nullptr : widgetNativeProbe.root == nullptr)) return false;
    auto* scene = cc::Director::getInstance()->getScene();
    if (!scene) return false;
    auto& manager = cc::Director::getInstance()->getWidgets();
    auto& probe = widgetNativeProbe;
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    const std::string before = std::string("widget-") + names[operation] + "-before";
    const std::string after = std::string("widget-") + names[operation] + "-after";
    se::frameTrace::executionCheckpoint(before.c_str());
    #endif
    widgetOperationEntries = 0;
    auto* isolate = v8::Isolate::GetCurrent();
    isolate->AddBeforeCallEnteredCallback(countWidgetOperationEntry);
    switch (operation) {
        case 0:
            probe.root = new cc::Node("Native widget probe");
            probe.root->addRef();
            probe.root->setActive(false);
            scene->addChild(probe.root);
            probe.root->addComponent<cc::UITransform>()->setContentSize(600, 400);
            probe.a = addWidgetProbeNode(probe.root, "A");
            probe.a->addComponent<cc::UITransform>()->setContentSize(300, 200);
            probe.b = addWidgetProbeNode(probe.root, "B");
            probe.b->addComponent<cc::UITransform>()->setContentSize(500, 300);
            probe.host = addWidgetProbeNode(probe.a, "Widget");
            probe.host->addComponent<cc::UITransform>();
            probe.widget = probe.host->addComponent<cc::Widget>();
            probe.widget->setAlignMode(cc::Widget::ALWAYS);
            probe.widget->setAlignFlags(cc::Widget::LEFT | cc::Widget::BOTTOM);
            probe.widget->setLeft(10);
            probe.widget->setBottom(20);
            break;
        case 1:
            probe.root->setActive(true);
            manager.refresh(scene);
            break;
        case 2:
            probe.widget->setLeft(17.25);
            manager.refresh(scene);
            break;
        case 3:
            probe.a->getComponent<cc::UITransform>()->setContentSize(400, 240);
            manager.refresh(scene);
            break;
        case 4:
            probe.host->setScale(-2, 0.5F, 1);
            probe.host->getComponent<cc::UITransform>()->setAnchorPoint(0.25F, 0.75F);
            manager.refresh(scene);
            break;
        case 5:
            probe.widget->setEnabled(false);
            probe.host->setPosition(21, 22, 0);
            probe.a->getComponent<cc::UITransform>()->setWidth(450);
            manager.refresh(scene);
            break;
        case 6:
            probe.widget->setEnabled(true);
            probe.widget->setDirty();
            manager.refresh(scene);
            break;
        case 7:
            probe.host->setParent(probe.b);
            manager.refresh(scene);
            break;
        case 8:
            probe.widget->setTarget(probe.root);
            manager.refresh(scene);
            break;
        case 9:
            probe.widget->setTarget(nullptr);
            probe.widget->setAlignMode(cc::Widget::ON_WINDOW_RESIZE);
            probe.b->getComponent<cc::UITransform>()->setContentSize(640, 360);
            manager.onResized(probe.root);
            manager.refresh(scene);
            break;
        case 10:
            probe.widget->setAlignMode(cc::Widget::ONCE);
            manager.refresh(scene);
            probe.widget->setLeft(99);
            manager.refresh(scene);
            probe.widget->setEnabled(false);
            probe.widget->setEnabled(true);
            probe.widget->setDirty();
            manager.refresh(scene);
            break;
        case 11:
            probe.widget->destroyImmediate();
            probe.widget = nullptr;
            break;
        case 12:
            probe.root->destroyImmediate();
            releaseWidgetNativeProbe();
            break;
    }
    isolate->RemoveBeforeCallEnteredCallback(countWidgetOperationEntry);
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint(after.c_str());
    #endif
    // Evidence is read in C++, outside the measured interval; no getComponent
    // or property API call from JS is needed to make the operation concrete.
    se::HandleObject result(se::Object::createPlainObject());
    result->setProperty("operation", se::Value(names[operation]));
    result->setProperty("entries", se::Value(widgetOperationEntries));
    result->setProperty("sceneChildren", se::Value(static_cast<uint32_t>(scene->getChildren().size())));
    result->setProperty("managedWidgets", se::Value(static_cast<uint32_t>(manager.getActiveCount())));
    result->setProperty("widget", se::Value(probe.widget != nullptr));
    result->setProperty("rootPeer", se::Value(probe.root && se::NativePtrToObjectMap::findFirst(probe.root)));
    result->setProperty("hostPeer", se::Value(probe.host && se::NativePtrToObjectMap::findFirst(probe.host)));
    result->setProperty("widgetPeer", se::Value(probe.widget && se::NativePtrToObjectMap::findFirst(probe.widget)));
    if (probe.host) {
        const auto& position = probe.host->getPosition();
        result->setProperty("x", se::Value(position.x));
        result->setProperty("y", se::Value(position.y));
        result->setProperty("z", se::Value(position.z));
        result->setProperty("active", se::Value(probe.host->isActiveInHierarchy()));
        result->setProperty("enabled", se::Value(probe.widget && probe.widget->isEnabledInHierarchy()));
        result->setProperty("components", se::Value(static_cast<uint32_t>(probe.host->getComponents().size())));
        result->setProperty("parent", se::Value(probe.host->getParent()->getName()));
    }
    state.rval().setObject(result);
    return true;
}
SE_BIND_FUNC(runNativeWidgetOperations)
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
        scene->load();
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
