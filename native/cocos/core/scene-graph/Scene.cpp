/****************************************************************************
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.
 
 http://www.cocos.com
 
 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
****************************************************************************/

#include "core/scene-graph/Scene.h"
#include "core/scene-graph/SceneGlobals.h"
#include "core/Root.h"

namespace cc {
CC_DEFINE_OBJECT_CLASS(Scene, Node);

Scene::Scene(const ccstd::string &name)
: ExactObjectClass(CLASS), Node(name) {
    _scene = this;
    if (Root::getInstance() != nullptr) {
        _renderScene = Root::getInstance()->createScene({});
    }
    _globals = ccnew SceneGlobals();
}

Scene::Scene() : Scene("") {}

Scene::~Scene() = default;

void Scene::setSceneGlobals(SceneGlobals *globals) { _globals = globals; }

void Scene::activate(bool active /* = true */) { // NOLINT(misc-unused-parameters)
#if CC_EDITOR
    this->notifyEditorAttached(active);
#endif
    //cjh
    //    Director::getInstance()->getNodeActivator()->activateNode(this, active);
    //     The test environment does not currently support the renderer
    //        if (!TEST) {
    _globals->activate(this);
    if (_renderScene) {
        _renderScene->activate();
    }
    //        }
}

bool Scene::destroy() {
    bool requested = false;
    return tryDestroy(requested) && requested;
}

bool Scene::tryDestroy(bool &requested) {
    requested = CCObject::destroy();
    if (requested) {
        for (size_t i = 0; i < _children.size(); ++i) {
            const IntrusivePtr<Node> child(_children[i]);
            if (!child->trySetActive(false)) {
                return false;
            }
        }
    }

    if (_renderScene != nullptr) {
        Root::getInstance()->destroyScene(_renderScene);
    }

    _active = false;
    setActiveInHierarchy(false);
    return true;
}

} // namespace cc
