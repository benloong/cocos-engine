/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_pointer_source.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/manual/NativeScreenAdapter.h"

namespace {
bool install(se::State& state) {
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "view") {
        const bool installed = install_native_view_methods(state.args()[0].toObject()->_getJSObject());
        state.rval().setBoolean(installed);
        return installed;
    }
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "screen-facade") {
        const bool installed = install_native_screen_facade_methods(state.args()[0].toObject()->_getJSObject());
        state.rval().setBoolean(installed);
        return installed;
    }
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "screen") {
        const bool installed = install_native_screen_adapter_methods(state.args()[0].toObject()->_getJSObject());
        state.rval().setBoolean(installed);
        return installed;
    }
    return false;
}
SE_BIND_FUNC(install)
} // namespace
bool register_native_pointer_source(se::Object* directorClass) {
    if (!register_native_screen_adapter_methods()) return false;
    se::Value method;
    return directorClass->defineFunction("_installPointerSources", _SE(install)) &&
           directorClass->getProperty("_installPointerSources", &method) && method.isObject() &&
           method.toObject()->defineOwnProperty("length", se::Value(9), false, false, true);
}
#else
bool register_native_pointer_source(se::Object*) { return true; }

#endif
