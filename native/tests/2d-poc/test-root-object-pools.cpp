/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <vector>
#include "core/Root.h"
#include "core/RootObjectPool.h"

int cocos_main(int, const char **) { return 0; }

namespace {
void require(bool value) {
    if (!value) std::abort();
}

class Model final : public cc::scene::Model {
public:
    Model() : id(created++) { ++alive; }
    ~Model() override { --alive; }
    void initialize() {
        ++initialized;
        cc::scene::Model::initialize();
    }
    void destroy() override {
        ++destroyed;
        cc::scene::Model::destroy();
    }
    int id;
    inline static int created{0};
    inline static int alive{0};
    inline static int initialized{0};
    inline static int destroyed{0};
};

class Light final : public cc::scene::Light {
public:
    Light() {
        ++created;
        ++alive;
    }
    ~Light() override { --alive; }
    inline static int created{0};
    inline static int alive{0};
};
} // namespace

int main() {
    cc::Root root(nullptr);
    auto *first = root.createModel<Model>();
    first->addRef();
    require(first->id == 9 && Model::created == 10 && first->getRefCount() == 2);
    root.destroyModel(first);
    require(root.createModel<Model>() == first && Model::initialized == 2);
    std::vector<Model *> models{first};
    for (int index = 0; index < 10; ++index) {
        auto *model = root.createModel<Model>();
        model->addRef();
        models.push_back(model);
    }
    require(Model::created == 20 && Model::alive == 20);
    for (auto *model : models) root.destroyModel(model);
    root.tryShrinkPools();
    require(Model::destroyed == 22);
    for (auto *model : models) model->release();
    require(Model::alive == 10);
    root.destroy();
    require(Model::alive == 0);

    auto *light = root.createLight<Light>();
    light->addRef();
    require(Light::created == 4 && light->getRefCount() == 2);
    light->setName("kept by recycle");
    root.recycleLight(light);
    require(light->getName() == "kept by recycle" && root.createLight<Light>() == light);
    root.destroyLight(light);
    require(light->getName().empty());
    auto *other = root.createLight<Light>();
    other->addRef();
    require(other != light && Light::created == 4);
    root.destroy();
    require(Light::alive == 2 && light->getRefCount() == 1 && other->getRefCount() == 1);
    light->release();
    other->release();
    require(Light::alive == 0);

    const int alive = Model::alive;
    int attempts = 0;
    try {
        cc::RootObjectPool<Model> failed([&] {
            if (++attempts == 4) throw std::runtime_error("factory failed");
            return new Model(); }, [](Model *model) { model->destroy(); }, 10);
        require(false);
    } catch (const std::runtime_error &) {
        require(attempts == 4 && Model::alive == alive);
    }
    std::puts("NATIVE_ROOT_OBJECT_POOLS_OK");
}
