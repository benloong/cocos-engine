/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <string>
#include "core/Director.h"

int cocos_main(int, const char **) { return 0; }

int main() {
    auto *director = cc::Director::getInstance();
    director->shutdown();
    const std::u16string scene{u'\u573A', u'\u666F', u'\0', 0xD800, 0xDC00, 0xDFFF};
    director->setLoadingScene(scene);
    if (director->getLoadingScene() != scene) std::abort();
    director->shutdown();
    if (!director->getLoadingScene().empty()) std::abort();
    director->initialize(nullptr, nullptr);
    if (!director->getLoadingScene().empty()) std::abort();
    director->shutdown();
    std::puts("NATIVE_DIRECTOR_STATE_OK");
}
