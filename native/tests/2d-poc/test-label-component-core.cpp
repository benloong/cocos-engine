/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include "2d/assets/BitmapFont.h"
#include "2d/components/Label.h"
#include "2d/components/Sprite.h"
#include "2d/framework/UIRendererManager.h"
#include "2d/framework/UITransform.h"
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
        std::fprintf(stderr, "LABEL_COMPONENT_CORE_FAILED %s\n", message);
        std::abort();
    }
}
void near(float value, float expected, const char *message) { check(std::fabs(value - expected) < .001F, message); }
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM");
    auto *root = new cc::Root(cc::gfx::DeviceManager::create());
    auto *files = cc::createFileUtils();
    cc::BuiltinResMgr builtins;
    builtins.addAsset("ui-sprite-material", new cc::Material());
    cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
    cc::NodeActivator::setRuntime(&runtime);
    auto &manager = cc::UIRendererManager::getInstance();
    auto *texture = new cc::Texture2D();
    texture->addRef();
    texture->create(8, 8);
    auto *frame = new cc::SpriteFrame();
    frame->addRef();
    frame->resetWithTexture(texture);
    auto *font = new cc::BitmapFontAsset();
    font->addRef();
    font->setSpriteFrame(frame);
    check(font->setConfigJson(R"({"fontSize":4,"fontDefDictionary":{"65":{"rect":{"x":0,"y":0,"width":2,"height":2},"xAdvance":2}}})"), "bitmap config");
    const auto frameRefs = frame->getRefCount(), textureRefs = texture->getRefCount();
    for (int cycle = 0; cycle < 50; ++cycle) {
        auto *node = new cc::Node("Label native owner");
        node->addRef();
        auto *transform = node->addComponent<cc::UITransform>();
        auto *label = node->addComponent<cc::Label>();
        label->addRef();
        auto *entity = label->getRenderEntity();
        entity->addRef();
        label->setFontSize(16);
        label->setLineHeight(20);
        label->setString("Native");
        check(runtime.activateNode(node, true), "activate");
        manager.updateAllDirtyRenderers();
        check(node->getComponents().size() == 2 && !node->getUIComponent(cc::Sprite::TYPE_ID), "Label owns no hidden Sprite component");
        check(node->getUserData() == entity && entity->getNode() == node && entity->getStaticDrawInfoSize() == 1, "Label owns the attached render entity");
        manager.updateAllDirtyRenderers();
        manager.updateAllDirtyRenderers();
        auto *draw = entity->getStaticRenderDrawInfo(0);
        check(draw->getVbCount() == 4 && draw->getIbCount() == 6 && draw->getTexture(), "TTF quad submission");
        const float x = draw->getVDataBuffer()[0];
        node->setPosition(7, 9, 0);
        manager.updateAllDirtyRenderers();
        near(entity->getStaticRenderDrawInfo(0)->getVDataBuffer()[0], x + 7, "world transform invalidation");
        transform->setAnchorPoint(0, 0);
        manager.updateAllDirtyRenderers();
        near(entity->getStaticRenderDrawInfo(0)->getVDataBuffer()[0], 7, "anchor-only invalidation");
        entity->updateInheritedOpacity(.25F);
        near(entity->getStaticRenderDrawInfo(0)->getVDataBuffer()[8], .25F, "inherited opacity");
        for (int mode : {1, 2, 0}) {
            label->setCacheMode(mode);
            manager.updateAllDirtyRenderers();
            check(entity->getStaticDrawInfoSize() == 1, "cache-mode replacement");
        }
        label->setFontAsset(font);
        label->setFontSize(4);
        label->setString(std::string(17000, 'A'));
        manager.updateAllDirtyRenderers();
        manager.updateAllDirtyRenderers();
        check(entity->getStaticDrawInfoSize() == 2 && entity->getStaticRenderDrawInfo(0)->getVbCount() == 65532 && entity->getStaticRenderDrawInfo(1)->getVbCount() == 2468, "bitmap chunk ownership and 16-bit limits");
        label->setEntityColorRGBA(12, 34, 56, 200);
        manager.updateAllDirtyRenderers();
        near(entity->getStaticRenderDrawInfo(1)->getVDataBuffer()[5], 12.F / 255, "bitmap tint updates every chunk");
        label->setEnabled(false);
        check(!entity->isEnabled(), "disable");
        label->setEnabled(true);
        manager.updateAllDirtyRenderers();
        check(entity->isEnabled(), "reenable");
        label->setString("");
        manager.updateAllDirtyRenderers();
        check(entity->getStaticDrawInfoSize() == 0, "clear invalidates borrowed buffers");
        label->setString("A");
        manager.updateAllDirtyRenderers();
        node->destroyImmediate();
        check(!label->getNode() && !cc::isObjectValid(label) && !entity->getNode() && entity->getStaticDrawInfoSize() == 0, "logical destruction retires retained entity buffers");
        check(label->getRefCount() == 1 && font->getRefCount() == 1 && frame->getRefCount() == frameRefs && texture->getRefCount() == textureRefs, "Node and Label release asset references");
        label->release();
        node->release();
        entity->release();
    }
    font->release();
    frame->release();
    texture->release();
    cc::NodeActivator::setRuntime(nullptr);
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized");
    delete root;
    delete files;
    std::puts("LABEL_COMPONENT_CORE_VERIFIED cycles=50 vm=false");
}
