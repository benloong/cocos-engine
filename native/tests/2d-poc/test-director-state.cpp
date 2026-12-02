/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <string>
#include "core/Director.h"
#include "core/Root.h"

int cocos_main(int, const char **) { return 0; }

int main() {
    auto *director = cc::Director::getInstance();
    director->shutdown();
    static uint64_t requestedFrame = 0;
    static uint64_t cancelledFrame = 0;
    director->setFrameDriver({
        [] { return ++requestedFrame; },
        [](uint64_t handle) { cancelledFrame = handle; },
        [](uint64_t handle) { return handle == 7; },
    });
    director->setEngineDriven(true);
    director->setEngineDriven(true);
    if (requestedFrame != 1 || !director->isEngineDriven()) std::abort();
    if (director->adoptFrameDriver(6) || !director->adoptFrameDriver(7)) std::abort();
    director->setEngineDriven(false);
    if (cancelledFrame != 7) std::abort();
    director->setFrameDriver({});
    if (director->adoptFrameDriver(7)) std::abort();
    const std::u16string scene{u'\u573A', u'\u666F', u'\0', 0xD800, 0xDC00, 0xDFFF};
    director->setLoadingScene(scene);
    if (director->getLoadingScene() != scene) std::abort();
    director->shutdown();
    if (!director->getLoadingScene().empty()) std::abort();
    director->initialize(nullptr, nullptr);
    if (!director->getLoadingScene().empty()) std::abort();
    director->shutdown();
    static cc::Root *observedRoot = nullptr;
    static int rootChanges = 0;
    director->setRootOwnership(+[](cc::Root *root) {
        if (cc::Director::getInstance()->getRoot() != root) std::abort();
        observedRoot = root;
        ++rootChanges;
    });
    auto *first = new cc::Root(nullptr);
    first->addRef();
    director->setRoot(first);
    director->setRoot(first);
    if (first->getRefCount() != 2 || director->getRoot() != first || observedRoot != first || rootChanges != 1) std::abort();
    auto *second = new cc::Root(nullptr);
    second->addRef();
    director->setRoot(second);
    if (first->getRefCount() != 1 || second->getRefCount() != 2 || rootChanges != 2) std::abort();
    first->release();
    if (cc::Root::getInstance() != second) std::abort();
    auto *temporary = new cc::Root(nullptr);
    temporary->addRef();
    temporary->release();
    if (cc::Root::getInstance() != second) std::abort();
    director->shutdown();
    if (director->getRoot() || observedRoot || rootChanges != 3 || second->getRefCount() != 1) std::abort();
    second->release();
    if (cc::Root::getInstance()) std::abort();
    std::puts("NATIVE_ROOT_OWNERSHIP_OK");
    std::puts("NATIVE_DIRECTOR_STATE_OK");
}
