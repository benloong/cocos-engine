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

#include "bindings/auto/jsb_assets_auto.h"
#include "bindings/auto/jsb_cocos_auto.h"
#include "bindings/manual/jsb_assets_manual.h"
#include "core/assets/Material.h"
#include "core/assets/SimpleTexture.h"
#include "core/assets/TextureBase.h"
#include "core/data/JSBNativeDataHolder.h"
#include "jsb_scene_manual.h"

#ifndef JSB_ALLOC
    #define JSB_ALLOC(kls, ...) new (std::nothrow) kls(__VA_ARGS__)
#endif

#ifndef JSB_FREE
    #define JSB_FREE(ptr) delete ptr
#endif

bool cc::bindings::setImageAssetData(ImageAsset *image, const se::Value &source) {
    if (!source.isObject()) return false;
    auto *object = source.toObject();
    uint8_t *data = nullptr;
    size_t size = 0;
    if (object->isTypedArray()) {
        se::Value buffer;
        uint8_t *base = nullptr;
        if (!object->getTypedArrayData(&data, &size) || !object->getProperty("buffer", &buffer) ||
            !buffer.isObject() || !buffer.toObject()->isArrayBuffer() ||
            !buffer.toObject()->getArrayBufferData(&base, nullptr)) return false;
        const auto begin = reinterpret_cast<uintptr_t>(base);
        const auto address = reinterpret_cast<uintptr_t>(data);
        return address >= begin && image->setPixelBuffer(buffer.toObject(), address - begin, size);
    }
    if (object->isArrayBuffer()) {
        return object->getArrayBufferData(&data, &size) && image->setPixelBuffer(object, 0, size);
    }
    if (object->_getClass() != __jsb_cc_JSBNativeDataHolder_class) return false;
    auto *holder = static_cast<JSBNativeDataHolder *>(object->getPrivateData());
    if (!holder) return false;
    image->setPixels(holder->getPixels());
    return true;
}

namespace {
bool exportMipmap(cc::ImageAsset *source, cc::ImageAsset *mipmap, se::Value &result) {
    if (!mipmap || !nativevalue_to_se(mipmap, result, nullptr) || !result.isObject()) return false;
    if (source == mipmap) return true;
    se::HandleObject view(mipmap->createMipDataView());
    se::HandleObject data(se::Object::createPlainObject());
    return view && data && data->defineOwnProperty("_data", se::Value(view)) &&
           data->defineOwnProperty("width", se::Value(mipmap->getWidth())) &&
           data->defineOwnProperty("height", se::Value(mipmap->getHeight())) &&
           data->defineOwnProperty("format", se::Value(static_cast<uint32_t>(mipmap->getFormat()))) &&
           data->defineOwnProperty("_compressed", se::Value(true)) &&
           result.toObject()->setProperty("_nativeData", se::Value(data));
}
} // namespace

bool cc::bindings::exportImageMipmap(ImageAsset *image, se::Value &result) {
    const auto mipmap = image->extractMipmap0();
    return exportMipmap(image, mipmap.get(), result);
}

bool cc::bindings::exportImageMipmaps(ImageAsset *image, se::Value &result) {
    const auto mipmaps = image->extractMipmaps();
    se::HandleObject array(se::Object::createArrayObject(mipmaps.size()));
    if (!array) return false;
    for (uint32_t i = 0; i < mipmaps.size(); ++i) {
        se::Value mipmap;
        if (!exportMipmap(image, mipmaps[i].get(), mipmap) || !array->setArrayElement(i, mipmap)) return false;
    }
    result.setObject(array);
    return true;
}

bool cc::bindings::clearTextureMipmapSlots(se::Object *texture) {
    const auto *type = texture->_getClass();
    if (type != __jsb_cc_Texture2D_class && type != __jsb_cc_TextureCube_class) return true;
    se::HandleObject empty(se::Object::createArrayObject(0));
    if (!empty || !texture->setProperty("_mipmaps", se::Value(empty))) return false;
    if (type != __jsb_cc_TextureCube_class) return true;
    se::Value atlas;
    return texture->getProperty("_mipmapAtlas", &atlas) &&
           (!atlas.isObject() || atlas.toObject()->setProperty("layout", se::Value(empty)));
}

static bool js_assets_SimpleTexture_registerListeners(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::SimpleTexture>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

    // NOTE: resolve the live JS wrapper from the native pointer at emit time instead of capturing
    // `s.thisObject()`. A native texture can outlive its JS wrapper (e.g. builtin textures kept alive
    // by builtinResMgr), so a captured raw se::Object* would dangle and a later event would call into a
    // dead object. Skip when no live wrapper exists. See registerPassesUpdatedListener below for details.
    cobj->on<cc::SimpleTexture::TextureUpdated>([](cc::SimpleTexture *emitter, cc::gfx::Texture *texture) {
        auto *se = se::ScriptEngine::getInstance();
        if (se == nullptr || !se->isValid() || se->isInCleanup() || se->isGarbageCollecting()) {
            return;
        }
        se::AutoHandleScope hs;
        se::Object *jsObject = se::NativePtrToObjectMap::findFirst(emitter);
        if (jsObject != nullptr) {
            se::Value arg0;
            nativevalue_to_se(texture, arg0, nullptr);
            se->callFunction(jsObject, "_onGFXTextureUpdated", 1, &arg0);
        }
    });

    cobj->on<cc::SimpleTexture::AfterAssignImage>([](cc::SimpleTexture *emitter, cc::ImageAsset *image) {
        auto *se = se::ScriptEngine::getInstance();
        if (se == nullptr || !se->isValid() || se->isInCleanup() || se->isGarbageCollecting()) {
            return;
        }
        se::AutoHandleScope hs;
        se::Object *jsObject = se::NativePtrToObjectMap::findFirst(emitter);
        if (jsObject != nullptr) {
            se::Value arg0;
            nativevalue_to_se(image, arg0, nullptr);
            se->callFunction(jsObject, "_onAfterAssignImage", 1, &arg0);
        }
    });

    return true;
}
SE_BIND_FUNC(js_assets_SimpleTexture_registerListeners) // NOLINT(readability-identifier-naming)

static bool js_assets_TextureBase_registerGFXSamplerUpdatedListener(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::TextureBase>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");
    // Resolve the live JS wrapper at emit time (see SimpleTexture/Material listeners above) so the
    // callback never targets a wrapper that has already been GC'd while the native object lives on.
    cobj->on<cc::TextureBase::SamplerUpdated>([](cc::TextureBase *emitter, cc::gfx::Sampler *sampler) {
        auto *se = se::ScriptEngine::getInstance();
        if (se == nullptr || !se->isValid() || se->isInCleanup() || se->isGarbageCollecting()) {
            return;
        }
        se::AutoHandleScope hs;
        se::Object *jsObject = se::NativePtrToObjectMap::findFirst(emitter);
        if (jsObject != nullptr) {
            se::Value arg0;
            nativevalue_to_se(sampler, arg0, nullptr);
            se->callFunction(jsObject, "_onGFXSamplerUpdated", 1, &arg0);
        }
    });

    return true;
}
SE_BIND_FUNC(js_assets_TextureBase_registerGFXSamplerUpdatedListener) // NOLINT(readability-identifier-naming)

static bool js_assets_Material_registerPassesUpdatedListener(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Material>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");
    // NOTE: Do NOT capture the JS wrapper (`s.thisObject()`) here. A native Material can outlive
    // its JS wrapper -- e.g. builtin "rt-*" materials are kept alive by builtinResMgr's IntrusivePtr
    // while their JS wrapper is GC'd after the owning sprite is destroyed. A captured raw se::Object*
    // would then dangle, and a later PassesUpdated (emitted from Material::update()/doDestroy()) would
    // invoke `_onPassesUpdated` on a dead object, producing:
    //   [SE_ERROR] _onPassesUpdated is not a function: undefined
    // Instead resolve the *current* live JS wrapper from the native pointer at emit time, and skip
    // when none exists (a freshly recreated wrapper syncs passes lazily via its `passes` getter).
    //
    // The engine-state guard below is also mandatory: PassesUpdated can be emitted from
    // Material::update()/copy()/doDestroy() while the script engine is being torn down (editor
    // engine restart / scene reload) or while a GC is in progress. In those windows `findFirst`
    // may still return an se::Object whose V8 persistent now points at a freed object, and calling
    // into it crashes inside ObjectWrap::handle() (`Local<Object>::New` on a dangling handle).
    // Never touch JS during cleanup or GC -- see native/cocos/bindings/docs/JSB2.0-learning.
    cobj->on<cc::Material::PassesUpdated>([](cc::Material *emitter) {
        auto *se = se::ScriptEngine::getInstance();
        if (se == nullptr || !se->isValid() || se->isInCleanup() || se->isGarbageCollecting()) {
            return;
        }
        se::AutoHandleScope hs;
        se::Object *jsObject = se::NativePtrToObjectMap::findFirst(emitter);
        if (jsObject != nullptr) {
            se->callFunction(jsObject, "_onPassesUpdated", 0, nullptr);
        }
    });

    return true;
}
SE_BIND_FUNC(js_assets_Material_registerPassesUpdatedListener) // NOLINT(readability-identifier-naming)

bool register_all_assets_manual(se::Object *obj) // NOLINT(readability-identifier-naming)
{
    // Get the ns
    se::Value nsVal;
    if (!obj->getProperty("jsb", &nsVal)) {
        se::HandleObject jsobj(se::Object::createPlainObject());
        nsVal.setObject(jsobj);
        obj->setProperty("jsb", nsVal);
    }

    __jsb_cc_SimpleTexture_proto->defineFunction("_registerListeners", _SE(js_assets_SimpleTexture_registerListeners));
    __jsb_cc_TextureBase_proto->defineFunction("_registerGFXSamplerUpdatedListener", _SE(js_assets_TextureBase_registerGFXSamplerUpdatedListener));
    __jsb_cc_Material_proto->defineFunction("_registerPassesUpdatedListener", _SE(js_assets_Material_registerPassesUpdatedListener));

    return true;
}
