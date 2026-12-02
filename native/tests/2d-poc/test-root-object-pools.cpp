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
cc::Root *retiringRoot{nullptr};
unsigned registrations{0};
bool retireDuringRegistration(cc::RootObjectPoolBase *) {
    ++registrations;
    retiringRoot->destroy();
    return true;
}
struct RetiringModel final : cc::scene::Model {
    void initialize() {
        retiringRoot->destroy();
        require(getRefCount() == 1);
    }
};
struct ReplacingModel final : cc::scene::Model {
    inline static ReplacingModel *replacement{nullptr};
    void initialize() {
        retiringRoot->destroy();
        replacement = retiringRoot->createModel<ReplacingModel>(false);
    }
};
void retireDuringViewChange(cc::Root *root, cc::scene::Model *) {
    if (retiringRoot) {
        retiringRoot = nullptr;
        root->destroy();
    }
}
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
    retiringRoot = &root;
    require(root.setPoolViews(nullptr, nullptr, nullptr, nullptr, retireDuringRegistration, nullptr));
    require(!root.createModel<Model>() && Model::alive == alive);
    require(!root.createLight<Light>() && Light::alive == 0);
    require(!root.createScriptModel(71, []() -> Model * { std::abort(); }) && !root.hasScriptModelPool(71));
    require(!root.createScriptLight(72, []() -> Light * { std::abort(); }) && !root.hasScriptLightPool(72));
    require(registrations == 4);
    require(root.setPoolViews(nullptr, nullptr, nullptr, nullptr, nullptr, nullptr));
    require(root.createModel<Model>() && root.createLight<Light>());
    require(root.setPoolViews(nullptr, nullptr, nullptr, nullptr, retireDuringRegistration, nullptr));
    require(registrations == 5 && Model::alive == alive && Light::alive == 0);
    require(root.setPoolViews(nullptr, nullptr, nullptr, nullptr, nullptr, nullptr));
    require(!root.createModel<RetiringModel>());
    require(!root.createModel<ReplacingModel>());
    require(ReplacingModel::replacement && root.hasPooledModel(ReplacingModel::replacement));
    root.destroy();
    ReplacingModel::replacement = nullptr;
    require(root.createModel<Model>());
    require(root.setPoolViews(retireDuringViewChange, nullptr, nullptr, nullptr, nullptr, nullptr));
    root.destroyModel(new Model());
    require(!retiringRoot && Model::alive == alive);
    require(root.setPoolViews(nullptr, nullptr, nullptr, nullptr, nullptr, nullptr));
    std::vector<Model *> createdA, createdB;
    auto factoryA = [&] { auto *model = new Model(); createdA.push_back(model); return model; };
    auto *scriptA = root.createScriptModel(11, factoryA);
    auto *scriptB = root.createScriptModel(22, [&] { auto *model = new Model(); createdB.push_back(model); return model; });
    require(createdA.size() == 10 && createdB.size() == 10 && scriptA == createdA.back() && scriptB == createdB.back());
    require(root.returnScriptModel(11, scriptA));
    require(root.createScriptModel(11, []() -> cc::scene::Model * { std::abort(); }) == scriptA);
    int partial = 0;
    require(root.createScriptModel(33, [&]() -> cc::scene::Model * { if (++partial == 3) return nullptr; return new Model(); }) == nullptr);
    require(!root.hasScriptModelPool(33) && Model::alive == alive + 22);
    require(root.createScriptModel(33, [] { return new Model(); }) != nullptr && root.hasScriptModelPool(33));
    int outer = 0, inner = 0;
    require(root.createScriptModel(44, [&] {
        if (++outer == 1) require(root.createScriptModel(44, [&] { ++inner; return new Model(); }) != nullptr);
        return new Model();
    }) != nullptr);
    require(outer == 10 && inner == 10);
    int firstLight = 0, secondLight = 0;
    auto *scriptLight = root.createScriptLight(11, [&] { ++firstLight; return new Light(); });
    require(root.createScriptLight(22, [&] { ++secondLight; return new Light(); }) != scriptLight && firstLight == 4 && secondLight == 4);
    require(root.returnScriptLight(11, scriptLight) && root.createScriptLight(11, []() -> cc::scene::Light * { std::abort(); }) == scriptLight);
    root.destroy();
    require(Model::alive == alive && Light::alive == 0);
    int destroying = 0;
    require(root.createScriptModel(55, [&] { if (++destroying == 1) root.destroy(); return new Model(); }) == nullptr);
    require(destroying == 10 && !root.hasScriptModelPool(55) && Model::alive == alive);
    int replacements = 0;
    auto *typed = root.createModel<cc::scene::Model>();
    require(root.returnModelToPool(typed));
    require(root.aliasScriptModelPool(101, [&] { ++replacements; return new cc::scene::Model(); }));
    require(root.createScriptModel(101, []() -> cc::scene::Model * { std::abort(); }) == typed && replacements == 0);
    for (int i = 0; i < 10; ++i) require(root.createScriptModel(101, []() -> cc::scene::Model * { std::abort(); }) != nullptr);
    require(replacements == 10);
    require(root.aliasScriptModelPool(102, [] { return new cc::scene::Model(); }));
    root.destroy();
    require(!root.hasScriptModelPool(101) && !root.hasScriptModelPool(102));
    auto *typedLight = root.createLight<Light>();
    require(root.returnLightToPool(typedLight));
    require(root.aliasScriptLightPool(101, std::type_index(typeid(Light)), [] { return new Light(); }));
    require(root.createScriptLight(101, []() -> cc::scene::Light * { std::abort(); }) == typedLight);
    root.destroy();
    require(Light::alive == 0);
    {
        int originalFactory = 0, replacementFactory = 0;
        cc::RootObjectPool<Model> *active = nullptr;
        cc::RootObjectPool<Model> pool([&] {
            ++originalFactory;
            active->setFactory([&] { ++replacementFactory; return new Model(); });
            return new Model(); }, [](Model *model) { model->destroy(); }, 2, {}, {}, false);
        active = &pool;
        require(pool.initialize() && originalFactory == 1 && replacementFactory == 1);
        pool.destroy();
    }
    require(Model::alive == alive);
    std::puts("NATIVE_ROOT_OBJECT_POOLS_OK");
}
