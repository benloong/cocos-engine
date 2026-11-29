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
cc::Root *shrinkingRoot{nullptr};
bool allowPoolView{true};
bool registerPoolView(cc::RootObjectPoolBase *) { return allowPoolView; }
bool destroyRootDuringShrink(cc::scene::Model *) {
    shrinkingRoot->destroy();
    return true;
}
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

    // View invalidation observes the new slot membership while the removed
    // object still owns its slot reference. In particular, refill may replace
    // a checked-out backing slot before its caller releases the object.
    int changes = 0;
    int removed = 0;
    cc::RootObjectPool<Model> *observed = nullptr;
    {
        cc::RootObjectPool<Model> pool([] { return new Model(); }, [](Model *model) { model->destroy(); }, 2,
                                       [&](Model *model) {
                                           ++changes;
                                           require(model->getRefCount() > 0);
                                           if (observed && !observed->contains(model)) ++removed;
                                       });
        observed = &pool;
        auto *one = pool.alloc();
        one->addRef();
        auto *two = pool.alloc();
        two->addRef();
        pool.alloc();
        require(!pool.contains(one) && !pool.contains(two) && removed == 2);
        pool.free(one);
        pool.free(two);
        pool.tryShrink();
        require(pool.contains(one) && !pool.contains(two));
        pool.destroy();
        require(!pool.contains(one));
        one->release();
        two->release();
        observed = nullptr;
    }
    require(changes > 4 && removed > 2 && Model::alive == alive);

    {
        int calls = 0;
        bool fail = true;
        cc::RootObjectPool<Model> pool([] { return new Model(); }, [](Model *model) { model->destroy(); }, 2, {},
                                       [&](Model *) { ++calls; return !fail; });
        for (int i = 0; i < 4; ++i) pool.free(new Model());
        require(pool.tryShrink() == cc::RootObjectPoolBase::ShrinkResult::CALLBACK_FAILED && calls == 1);
        fail = false;
        require(pool.tryShrink() == cc::RootObjectPoolBase::ShrinkResult::COMPLETE && calls == 4);
        pool.destroy();
    }
    require(Model::alive == alive);
    {
        cc::RootObjectPool<Model> *active = nullptr;
        cc::RootObjectPool<Model> pool([] { return new Model(); }, [](Model *model) { model->destroy(); }, 2, {},
                                       [&](Model *model) { active->destroy(); require(model->getRefCount() > 0); return true; });
        active = &pool;
        for (int i = 0; i < 4; ++i) pool.free(new Model());
        require(pool.tryShrink() == cc::RootObjectPoolBase::ShrinkResult::INVALID_SIZE);
    }
    require(Model::alive == alive);
    shrinkingRoot = &root;
    require(root.setPoolViews(nullptr, nullptr, destroyRootDuringShrink, nullptr, nullptr, nullptr));
    models.clear();
    for (int i = 0; i < 11; ++i) {
        auto *model = root.createModel<Model>();
        model->addRef();
        models.push_back(model);
    }
    // Membership of a backing slot is distinct from the existence of its
    // type pool: refill has already replaced the first checked-out slots.
    require(!root.hasPooledModel(models.front()) && root.hasModelPool(models.front()));
    for (auto *model : models) root.destroyModel(model);
    root.tryShrinkPools();
    require(!root.hasModelPool(models.front()) && Model::alive == alive + 11);
    for (auto *model : models) model->release();
    require(Model::alive == alive);
    shrinkingRoot = nullptr;
    require(root.setPoolViews(nullptr, nullptr, nullptr, nullptr, registerPoolView, nullptr));
    allowPoolView = false;
    require(root.createModel<Model>() != nullptr && !root.arePoolViewsReady());
    allowPoolView = true;
    require(root.setPoolViews(nullptr, nullptr, nullptr, nullptr, registerPoolView, nullptr) && root.arePoolViewsReady());
    root.destroy();
    require(Model::alive == alive);
    std::puts("NATIVE_ROOT_OBJECT_POOLS_OK");
}
