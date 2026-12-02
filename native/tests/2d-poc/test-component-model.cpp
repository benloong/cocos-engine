/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <type_traits>
#include <utility>
#include "2d/assets/LabelAtlas.h"
#include "2d/assets/TTFFont.h"
#include "2d/components/Sprite.h"
#include "2d/framework/Canvas.h"
#include "2d/framework/Toggle.h"
#include "2d/framework/UIOpacity.h"
#include "2d/framework/UITransform.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/assets/Prefab.h"
#include "core/assets/RenderTexture.h"
#include "core/assets/Texture2D.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/Scene.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "COMPONENT_MODEL_FAILED %s\n", message);
        std::abort();
    }
}
template <class T, class = void>
struct HasManagedPredicate : std::false_type {};
template <class T>
struct HasManagedPredicate<T, std::void_t<decltype(std::declval<T>().isManagedComponent())>> : std::true_type {};
struct Counts {
    unsigned load{0};
    unsigned enable{0};
    unsigned disable{0};
    unsigned destroy{0};
    unsigned dispose{0};
};
struct CallbackLease {
    int &live;
    explicit CallbackLease(int &live) : live(live) { ++live; }
    CallbackLease(const CallbackLease &other) : live(other.live) { ++live; }
    ~CallbackLease() { --live; }
};
struct Probe final : cc::Component {
    explicit Probe(Counts &counts, cc::Node *duringConstruction = nullptr) : counts(counts) {
        if (duringConstruction) {
            check(!duringConstruction->attachComponent(this), "cannot mount an unretained constructing object");
        }
    }
    ~Probe() override { ++counts.dispose; }
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE | DESTROY; }
    void invokeOnLoad() override { ++counts.load; }
    void invokeOnEnable() override { ++counts.enable; }
    void invokeOnDisable() override { ++counts.disable; }
    void invokeOnDestroy() override { ++counts.destroy; }
    Counts &counts;
};

struct Extension : cc::Button {
    CC_DECLARE_COMPONENT_CLASS(Extension)
};
CC_DEFINE_COMPONENT_CLASS(Extension, cc::Button);
struct DerivedExtension : Extension {
    CC_DECLARE_COMPONENT_CLASS(DerivedExtension)
};
CC_DEFINE_COMPONENT_CLASS(DerivedExtension, Extension);

void rendererAssetQuery() {
    cc::LabelAtlas atlas;
    cc::TTFFont ttf;
    cc::Texture2D regular;
    cc::RenderTexture target;
    const cc::Asset *font = &atlas;
    check(cc::CCObject::cast<const cc::BitmapFontAsset>(font) == &atlas &&
              cc::CCObject::cast<const cc::FontAsset>(font) == &atlas &&
              !cc::CCObject::cast<const cc::TTFFont>(font),
          "atlas uses bitmap glyphs and inherits Font");
    font = &ttf;
    check(cc::CCObject::cast<const cc::TTFFont>(font) == &ttf &&
              cc::CCObject::cast<const cc::FontAsset>(font) == &ttf &&
              !cc::CCObject::cast<const cc::BitmapFontAsset>(font),
          "TTF and bitmap are distinct font types");
    cc::TextureBase *texture = &regular;
    check(!cc::CCObject::cast<cc::RenderTexture>(texture) && cc::CCObject::cast<const cc::TextureBase>(&regular) == &regular,
          "ordinary texture uses the regular material variant");
    texture = &target;
    check(cc::CCObject::cast<cc::RenderTexture>(texture) == &target &&
              cc::CCObject::cast<const cc::Asset>(texture) == &target &&
              !cc::CCObject::cast<cc::RenderTexture>(nullptr),
          "render-target identity survives an Asset or TextureBase view");
}

void componentQuery() {
    struct UnregisteredLeaf final : DerivedExtension {};
    struct NumericAlias final : cc::Component {
        uint32_t getTypeId() const override { return cc::Canvas::TYPE_ID; }
    };
    cc::Node host("component query");
    auto *alias = host.addComponent<NumericAlias>();
    auto *toggle = host.addComponent<cc::Toggle>();
    auto *extension = host.addComponent<UnregisteredLeaf>();
    auto *sprite = host.addComponent<cc::Sprite>();
    auto *script = host.addScriptComponent("User");
    cc::CCObject plain;
    cc::Prefab prefab;
    cc::Scene scene;
    const cc::CCObject *sceneObject = &scene;
    const cc::CCObject *ordinaryNode = &host;
    check(cc::Node::isNode(ordinaryNode) && !cc::Node::isNode(sceneObject) && !cc::Node::isNode(&prefab) &&
              !cc::Node::isNode(static_cast<const cc::CCObject *>(nullptr)),
          "the native normal-node predicate accepts const erased nodes and excludes scenes, assets and null");
    check(cc::CCObject::cast<const cc::Node>(sceneObject) == &scene && cc::CCObject::cast<const cc::Scene>(sceneObject) == &scene,
          "an erased const scene retains its node ancestry");
    check(!cc::CCObject::cast<cc::Scene>(&host) && !cc::CCObject::cast<cc::Node>(&plain) && !cc::CCObject::cast<cc::Component>(&prefab),
          "unrelated object families never resolve as nodes or components");
    check(cc::CCObject::cast<cc::Asset>(&prefab) == &prefab && cc::CCObject::cast<cc::Prefab>(&prefab) == &prefab &&
              cc::CCObject::cast<Extension>(extension) == extension && !cc::CCObject::cast<cc::Asset>(script),
          "erased native objects resolve through their registered ancestors");
    check(!cc::Component::cast<cc::Canvas>(nullptr) && !cc::Component::cast<cc::Sprite>(script), "nullable and wrong-kind binding receivers return no component");
    check(alias && !host.getComponent<cc::Canvas>(), "a numeric UI slot does not establish concrete class identity");
    check(host.getComponent<cc::Component>() == alias && host.getComponent<cc::Button>() == toggle, "base lookup selects first matching component");
    check(host.getComponent<Extension>() == extension && host.getComponent<DerivedExtension>() == extension, "native extension queries preserve inherited and exact types");
    check(host.getComponent<const cc::Sprite>() == sprite && host.getComponent<cc::UIRenderer>() == sprite, "const and renderer base queries select Sprite");
    check(host.getComponent<cc::ScriptComponent>() == script, "script query uses native script identity");
    check(host.removeComponent(toggle) && host.getComponent<cc::Button>() == extension, "unregistered extension remains a Button after the first match is removed");
}
#if defined(CC_NATIVE_COMPONENT_API)
static_assert(!HasManagedPredicate<cc::Component>::value, "Native API has no per-instance managed mode");
void nativeModel() {
    cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
    cc::NodeActivator::setRuntime(&runtime);
    Counts directCounts, factoryCounts;
    auto *host = new cc::Node("one component array");
    host->addRef();
    auto *direct = new Probe(directCounts, host);
    check(!direct->getComponentId().empty() && !direct->getNode() && !direct->getRefCount(), "ordinary C++ construction assigns identity before factory ownership");
    const auto identity = direct->getComponentId();
    direct->setNode(host);
    host->addUIComponent(direct);
    check(!direct->getNode() && host->getComponents().empty() && !host->getUIComponent(), "legacy setters cannot establish a second mounting path");
    direct->addRef();
    check(host->attachComponent(direct) && direct->getRefCount() == 2, "ordinary retained C++ object mounts with one Node reference");
    auto *factory = host->addComponent<Probe>(factoryCounts);
    auto *script = host->addScriptComponent("UserType");
    check(factory && script && factory->getComponentId() != identity && script->getComponentId() != identity && host->getComponents().size() == 3, "direct, factory and script instances share one ordered array");
    check(host->getComponents()[0] == direct && host->getComponents()[1] == factory && host->getComponents()[2] == script, "construction route does not change component order");
    check(!directCounts.load && !factoryCounts.load && !directCounts.enable, "storage alone invokes no lifecycle hooks");
    check(runtime.activateNode(host, true), "activate Node");
    check(directCounts.load == 1 && directCounts.enable == 1 && factoryCounts.load == 1 && factoryCounts.enable == 1, "both construction routes use the same activation");
    direct->setEnabled(false);
    direct->setEnabled(false);
    direct->setEnabled(true);
    check(directCounts.load == 1 && directCounts.enable == 2 && directCounts.disable == 1, "native activation owns enable transitions");
    {
        const auto snapshot = host->getComponents();
        check(host->removeComponent(direct) && !direct->getNode(), "unmount detaches the component");
        check(snapshot[0] == direct && direct->getRefCount() == 2, "array snapshot keeps the detached component alive");
    }
    check(direct->getRefCount() == 1, "only the caller retains the detached component after snapshot release");
    check(host->attachComponent(direct) && direct->getComponentId() == identity, "remount preserves constructor identity");
    runtime.activateComponent(direct);
    check(directCounts.load == 1 && directCounts.enable == 3 && directCounts.disable == 2, "remount does not repeat onLoad");
    direct->setNode(nullptr);
    check(direct->getNode() == host, "legacy setter cannot detach an owned component");
    auto *layout = host->addComponent<cc::UITransform>();
    layout->addRef();
    int liveCallbacks = 0, sizeChanges = 0;
    {
        CallbackLease lease(liveCallbacks);
        layout->setSizeChangedCallback([&, lease](float, float) { ++sizeChanges; });
    }
    layout->setContentSize(80, 20);
    check(liveCallbacks > 0 && sizeChanges == 1, "layout holds its callback before logical retirement");
    host->destroyImmediate();
    check(host->getComponents().empty() && !direct->isValid() && !direct->getNode() && direct->getRefCount() == 1, "Node logical retirement owns destruction despite external retention");
    check(directCounts.destroy == 1 && directCounts.disable == 3 && factoryCounts.destroy == 1 && factoryCounts.dispose == 1, "logical hooks and physical release each run once");
    check(!liveCallbacks && !layout->isValid() && !layout->getNode(), "logical retirement releases callbacks despite wrapper-style external retention");
    layout->setContentSize(90, 30);
    check(sizeChanges == 1, "retired layout cannot execute its old callback");
    layout->release();
    host->release();
    direct->release();
    check(directCounts.dispose == 1, "last external reference releases ordinary construction");
    Counts standaloneCounts;
    auto *standalone = new Probe(standaloneCounts);
    standalone->addRef();
    standalone->destroyImmediate();
    check(!standalone->isValid() && !standaloneCounts.destroy && standalone->getRefCount() == 1, "unmounted ordinary component can retire without fake mode state");
    standalone->release();
    check(standaloneCounts.dispose == 1, "unmounted ordinary component releases once");
    cc::NodeActivator::setRuntime(nullptr);
}
#else
static_assert(HasManagedPredicate<cc::Component>::value, "OFF preserves the legacy backend ABI");
void legacyModel() {
    cc::UIOpacity backend;
    Counts counts;
    auto *owned = cc::Component::create<Probe>(counts);
    {
        cc::Node host("OFF rollback");
        backend.setNode(&host);
        check(backend.getComponentId().empty() && host.getUIComponent(cc::UIOpacity::TYPE_ID) == &backend && !backend.getRefCount(), "OFF keeps its non-owning backend index");
        check(!host.attachComponent(&backend) && host.attachComponent(owned) && owned->getRefCount() == 2, "OFF separates legacy backend from Node-owned factories");
    }
    check(!backend.getNode() && !owned->getNode() && owned->getRefCount() == 1, "OFF teardown releases both paths correctly");
    owned->release();
    check(counts.dispose == 1, "OFF factory lifetime preserved");
}
#endif
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM");
#if CC_REF_LEAK_DETECTION
    {
        cc::IntrusivePtr<cc::Node> host(new cc::Node("leak report"));
        cc::IntrusivePtr<cc::ScriptComponent> external(host->addScriptComponent("DiagnosticProbe"));
        check(external && external->getRefCount() == 2, "Node and caller own the script component");
        std::puts("LEAK_REPORT_MOUNTED");
        cc::RefCounted::printLeaks();
        check(host->removeComponent(external.get()) && external->getRefCount() == 1, "caller owns the detached script component");
        std::puts("LEAK_REPORT_DETACHED");
        cc::RefCounted::printLeaks();
    }
    std::puts("LEAK_REPORT_RELEASED");
    cc::RefCounted::printLeaks();
    std::puts("LEAK_REPORT_END");
#endif
    componentQuery();
    rendererAssetQuery();
    for (unsigned cycle = 0; cycle < 100; ++cycle) {
#if defined(CC_NATIVE_COMPONENT_API)
        nativeModel();
#else
        legacyModel();
#endif
    }
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized");
#if defined(CC_NATIVE_COMPONENT_API)
    std::puts("COMPONENT_MODEL_VERIFIED cycles=100 mode=ON vm=false");
#else
    std::puts("COMPONENT_MODEL_VERIFIED cycles=100 mode=OFF vm=false");
#endif
}
