/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include "2d/components/Graphics.h"
#include "2d/components/Mask.h"
#include "2d/components/Sprite.h"
#include "2d/framework/UIRendererManager.h"
#include "2d/framework/UITransform.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/Root.h"
#include "core/assets/Material.h"
#include "core/builtin/BuiltinResMgr.h"
#include "core/component/NodeActivator.h"
#include "platform/FileUtils.h"
#include "renderer/GFXDeviceManager.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "MASK_COMPONENT_CORE_FAILED %s\n", message);
        std::abort();
    }
}
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM");
    auto *root = new cc::Root(cc::gfx::DeviceManager::create());
    auto *files = cc::createFileUtils();
    cc::BuiltinResMgr builtins;
    builtins.addAsset("ui-graphics-material", new cc::Material());
    builtins.addAsset("ui-sprite-material", new cc::Material());
    cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
    cc::NodeActivator::setRuntime(&runtime);
    auto &manager = cc::UIRendererManager::getInstance();
    for (int cycle = 0; cycle < 50; ++cycle) {
        auto *node = new cc::Node("Mask native owner");
        node->addRef();
        auto *ui = node->addComponent<cc::UITransform>();
        ui->setContentSize(20, 40);
        auto *mask = node->addComponent<cc::Mask>();
        mask->addRef();
        auto *entity = mask->getGraphicsEntity();
        entity->addRef();
        check(runtime.activateNode(node, true), "activate");
        manager.updateAllDirtyRenderers();
        check(node->getComponents().size() == 2 && !node->getUIComponent(cc::Graphics::TYPE_ID), "no hidden Graphics component");
        check(entity->getNode() == node && entity->getRenderTransform() == node && node->getUserData() == entity, "Mask owns its stencil entity");
        check(entity->getRenderDrawInfosSize() == 1 && mask->isHitWorldPointXY(0, 0), "rectangle submission and input bounds");
        mask->setRadius(3);
        mask->setType(1);
        manager.updateAllDirtyRenderers();
        check(entity->getRenderDrawInfosSize() == 1 && mask->isHitWorldPointXY(0, 0), "ellipse submission");
        mask->setInverted(true);
        check(entity->getIsMaskInverted() && !mask->isHitWorldPointXY(0, 0), "inversion");
        mask->setInverted(false);
        mask->setEnabled(false);
        check(!entity->isEnabled(), "disable");
        mask->setEnabled(true);
        manager.updateAllDirtyRenderers();
        check(entity->isEnabled(), "reenable");
        mask->setType(2);
        auto *source = mask->ensureGraphicsSource();
        check(source && source->getNode() != node, "public path source uses its own Node component");
        source->addRef();
        auto *material = new cc::Material();
        material->addRef();
        source->setMaterial(material);
        source->clear();
        source->rect(0, 0, 10, 10);
        source->fill();
        manager.updateAllDirtyRenderers();
        check(entity->getRenderDrawInfosSize() == 1 && entity->getRenderDrawInfoAt(0)->getMaterial() == material, "source geometry and material");
        source->clear();
        manager.updateAllDirtyRenderers();
        check(!entity->getRenderDrawInfosSize(), "source clear");
        if (cycle == 0) {
            for (int i = 0; i < 18000; ++i) source->rect(i * 2, 0, 1, 1);
            source->fill();
            manager.updateAllDirtyRenderers();
            check(entity->getRenderDrawInfosSize() > 1, "shared mesh splits above 16-bit vertex limits");
            source->clear();
        }
        source->rect(0, 0, 10, 10);
        source->fill();
        manager.updateAllDirtyRenderers();
        source->destroyImmediate();
        check(!entity->getRenderDrawInfosSize() && material->getRefCount() == 1, "source retirement immediately releases consumer material and buffers");
        manager.updateAllDirtyRenderers();
        check(!entity->getRenderDrawInfosSize(), "retired source stays empty");
        source->release();
        material->release();
        mask->setType(0);
        manager.updateAllDirtyRenderers();
        check(entity->getRenderDrawInfosSize() == 1, "return to rectangle");
        cc::IntrusivePtr<cc::Graphics> retainedPath(mask->ensureGraphicsSource());
        check(retainedPath && retainedPath->getNode()->getParent() == node, "explicit path access returns the hidden child component");
        cc::IntrusivePtr<cc::Node> pathNode(retainedPath->getNode());
        if (cycle == 0) {
            retainedPath->setLineWidth(9);
            auto *clone = cc::Node::instantiate(node);
            check(clone && clone->getChildren().size() == 1, "clone has one stencil helper");
            auto *clonedMask = clone->getComponent<cc::Mask>();
            auto *clonedPath = clonedMask ? clonedMask->ensureGraphicsSource() : nullptr;
            check(clonedPath && clonedPath != retainedPath.get() && clonedPath->getNode()->getParent() == clone &&
                      clonedPath->getLineWidth() == 9,
                  "clone remaps the helper and its configuration");
            clone->destroyImmediate();
            clone->release();
        }
        mask->setType(3);
        check(!cc::isObjectValid(retainedPath.get()) && !cc::isObjectValid(pathNode.get()), "switching to Sprite retires the retained Graphics and helper node");
        auto *sprite = mask->ensureStencilSprite();
        check(sprite && sprite->getNode() == node && mask->getRenderEntity() == sprite->getRenderEntity() && !entity->getNode(), "image stencil uses the Node-owned Sprite");
        mask->setType(0);
        manager.updateAllDirtyRenderers();
        check(entity->getNode() == node && !node->getComponent<cc::Sprite>(), "mode switch retires only selected stencil Sprite");
        node->destroyImmediate();
        check(!mask->getNode() && !cc::isObjectValid(mask) && !entity->getNode() && !entity->getRenderTransform() && !entity->getRenderDrawInfosSize(), "logical destruction invalidates retained stencil entity");
        check(mask->getRefCount() == 1, "only explicit Mask reference remains");
        mask->release();
        node->release();
        entity->release();
    }
    cc::NodeActivator::setRuntime(nullptr);
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized");
    delete root;
    delete files;
    std::puts("MASK_COMPONENT_CORE_VERIFIED cycles=50 vm=false");
}
