/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include "2d/assets/Font.h"
#include "2d/assets/SpriteAtlas.h"
#include "2d/assets/SpriteFrame.h"
#include "2d/assets/TTFFont.h"
#include "2d/components/Label.h"
#include "2d/components/RichText.h"
#include "2d/components/Sprite.h"
#include "2d/framework/UIRendererManager.h"
#include "2d/framework/UITransform.h"
#include "2d/renderer/RenderEntity.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/Root.h"
#include "core/assets/Material.h"
#include "core/assets/Texture2D.h"
#include "core/builtin/BuiltinResMgr.h"
#include "core/component/NodeActivator.h"
#include "platform/FileUtils.h"
#include "renderer/GFXDeviceManager.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "RICHTEXT_COMPONENT_CORE_FAILED %s\n", message);
        std::abort();
    }
}
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "VM is not initialized");
    auto *root = new cc::Root(cc::gfx::DeviceManager::create());
    cc::BuiltinResMgr builtins;
    builtins.addAsset("ui-sprite-material", new cc::Material());
    auto *files = cc::createFileUtils();
    cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
    cc::NodeActivator::setRuntime(&runtime);
    auto *texture = new cc::Texture2D();
    texture->addRef();
    texture->create(8, 8);
    auto *frame = new cc::SpriteFrame();
    frame->addRef();
    frame->resetWithTexture(texture);
    auto *atlas = new cc::SpriteAtlas();
    atlas->addRef();
    atlas->addSpriteFrame("icon", frame);
    auto *font = new cc::TTFFont();
    font->addRef();
    font->setFontFamily("Arial");
    const auto frameRefs = frame->getRefCount(), textureRefs = texture->getRefCount();
    for (int cycle = 0; cycle < 50; ++cycle) {
        auto *host = new cc::Node("RichText no VM");
        host->addRef();
        auto *rich = host->addComponent<cc::RichText>();
        rich->setFontAsset(font);
        rich->setImageAtlas(atlas);
        rich->setFontSize(16);
        rich->setLineHeight(20);
        rich->setString("<color=#ef1234>native</color><img src=\"icon\" width=8 height=8/>");
        check(runtime.activateNode(host, true), "activate native host");
        check(host->getChildren().size() == 2 && host->getComponents().size() == 2, "segment renderers belong to child nodes");
        auto *labelNode = host->getChildren()[0].get();
        auto *imageNode = host->getChildren()[1].get();
        auto *label = labelNode->getComponent<cc::Label>();
        auto *layout = labelNode->getComponent<cc::UITransform>();
        cc::IntrusivePtr<cc::Node> retainedImageNode(imageNode);
        cc::IntrusivePtr<cc::Sprite> sprite(imageNode->getComponent<cc::Sprite>());
        check(label && layout && sprite &&
                  labelNode->getComponents().size() == 2 && imageNode->getComponents().size() == 2,
              "both segment kinds use Node-owned component arrays");
        check(label->getNode() == labelNode && layout->getNode() == labelNode &&
                  !!(label->_objFlags & cc::CCObject::Flags::IS_ON_LOAD_CALLED) &&
                  !!(label->_objFlags & cc::CCObject::Flags::IS_ON_ENABLE_CALLED),
              "segment lifecycle is activated by C++");
        labelNode->addRef();
        label->addRef();
        layout->addRef();
        cc::UIRendererManager::getInstance().updateAllDirtyRenderers();
        check(label->getString() == "native" && label->getColorBits() == 0xff3412efU && label->getContentWidth() > 0,
              "native text measurement, style and rendering run without a VM");
        check(label->getRenderEntity()->getStaticDrawInfoSize() > 0 &&
                  imageNode->getComponent<cc::Sprite>()->getRenderEntity()->getStaticDrawInfoSize() > 0,
              "both segment kinds submit native draw data without a VM");
        rich->setEnabled(false);
        check(!labelNode->isActive() && !(label->_objFlags & cc::CCObject::Flags::IS_ON_ENABLE_CALLED), "native disable reaches segment renderer");
        rich->setString("");
        check(host->getChildren().size() == 2, "disabled rich text defers layout");
        rich->setEnabled(true);
        check(host->getChildren().empty() && cc::isObjectValid(label) && label->getNode() == labelNode && !labelNode->getParent(),
              "pooled segment keeps Node ownership while inactive");
        check(cc::isObjectValid(sprite.get()) && sprite->getNode() == imageNode && !imageNode->getParent() && !sprite->getFrame(),
              "pooled images keep their Sprite but release the old frame");
        rich->setString("reused<img src=\"icon\" width=8 height=8/>");
        check(host->getChildren().size() == 2 && host->getChildren()[0].get() == labelNode &&
                  labelNode->getComponent<cc::Label>() == label && label->getString() == "reused",
              "pool reuse preserves native component identity");
        check(host->getChildren()[1].get() == imageNode && imageNode->getComponent<cc::Sprite>() == sprite.get() &&
                  sprite->getFrame() == frame,
              "image reuse restores the frame on the same Sprite");
        rich->setString("reused");
        rich->destroyImmediate();
        check(host->getChildren().empty() && !cc::isObjectValid(labelNode) && !cc::isObjectValid(label) &&
                  !cc::isObjectValid(layout) && !label->getNode() && !layout->getNode(),
              "owner destruction retires components despite external references");
        check(!cc::isObjectValid(retainedImageNode.get()) && !cc::isObjectValid(sprite.get()) && !sprite->getNode(),
              "owner destruction also retires pooled Sprites with external references");
        check(labelNode->getRefCount() == 1 && label->getRefCount() == 1 && layout->getRefCount() == 1,
              "only the explicit test references survive segment destruction");
        check(font->getRefCount() == 1 && atlas->getRefCount() == 1 && frame->getRefCount() == frameRefs && texture->getRefCount() == textureRefs,
              "segment pools and private measurement node release all shared resources");
        layout->release();
        label->release();
        labelNode->release();
        host->destroyImmediate();
        host->release();
    }
    font->release();
    atlas->release();
    frame->release();
    texture->release();
    cc::NodeActivator::setRuntime(nullptr);
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized after all native work");
    delete root;
    delete files;
    std::puts("RICHTEXT_COMPONENT_CORE_VERIFIED cycles=50 vm=false");
}
