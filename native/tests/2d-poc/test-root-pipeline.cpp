/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include "application/ApplicationManager.h"
#include "application/CocosApplication.h"
#include "core/Root.h"
#include "platform/BasePlatform.h"
#include "platform/interfaces/modules/ISystemWindow.h"
#include "platform/interfaces/modules/ISystemWindowManager.h"
#include "renderer/gfx-base/GFXDevice.h"
#include "renderer/pipeline/GlobalDescriptorSetManager.h"
#include "renderer/pipeline/deferred/DeferredPipeline.h"

int cocos_main(int, const char **) { return 0; }

namespace {
void check(bool condition, const char *message) {
    if (!condition) {
        std::fprintf(stderr, "%s\n", message);
        std::abort();
    }
}

template <class Base>
class RejectedPipeline final : public Base {
public:
    bool activate(cc::gfx::Swapchain *swapchain) override {
        auto *root = cc::Root::getInstance();
        check(swapchain && root->getMainWindow()->getSwapchain() == swapchain, "activation swapchain");
        check(root->getPipeline() == this->getPipelineRuntime() && root->getPipeline(), "installed bridge during activate");
        check(!root->getCustomPipeline() && !root->getNativePipeline(), "legacy bridge classified as custom");
        return false;
    }
    bool destroy() override {
        ++destroyCalls;
        return Base::destroy();
    }
    inline static unsigned destroyCalls{0};
};
} // namespace

int main() {
    cc::pipeline::GlobalDSManager::setDescriptorSetLayout();
    check(cc::BasePlatform::getPlatform()->init() == 0, "platform initialization");
    auto *applications = cc::ApplicationManager::getInstance();
    auto app = applications->createApplication<cc::CocosApplication>(0, nullptr);
    check(app->getEngine()->init() == 0, "engine initialization");
    {
        cc::Root root(cc::gfx::Device::getInstance());
        cc::ISystemWindowInfo info;
        info.width = info.height = 32;
        info.flags = cc::ISystemWindow::CC_WINDOW_HIDDEN;
        check(root.createSystemWindow(info) == cc::ISystemWindow::mainWindowId, "main system window");
        root.initialize(nullptr);
        check(!root.getPipeline() && !root.getCustomPipeline(), "empty root");

        using Legacy = RejectedPipeline<cc::pipeline::RenderPipeline>;
        using Deferred = RejectedPipeline<cc::pipeline::DeferredPipeline>;
        cc::IntrusivePtr<Legacy> legacy = new Legacy;
        check(!root.setRenderPipeline(legacy) && !root.isUsingDeferredPipeline(), "ordinary legacy failure");
        check(legacy->getRefCount() == 2 && legacy->getPipelineRuntime() == root.getPipeline(), "failed bridge ownership");

        cc::IntrusivePtr<Deferred> deferred = new Deferred;
        check(!root.setRenderPipeline(deferred) && root.isUsingDeferredPipeline(), "deferred subclass failure");
        check(!legacy->getPipelineRuntime() && legacy->getRefCount() == 1, "replaced bridge detached");
        check(Legacy::destroyCalls == 0 && legacy->destroy(), "replacement preserves caller-owned asset");
        check(deferred->getPipelineRuntime() == root.getPipeline() && root.getPipeline(), "failed deferred bridge retained");
        deferred = nullptr;
        root.destroy();
        check(!root.getPipeline() && !root.getCustomPipeline() && Deferred::destroyCalls == 1, "failed pipeline cleanup");
        root.destroy();
        check(Deferred::destroyCalls == 1 && cc::CCObject::deferredDestroy(), "repeat cleanup");
    }
    applications->releaseAllApplications();
    app.reset();
    std::puts("ROOT_PIPELINE_OK");
}
