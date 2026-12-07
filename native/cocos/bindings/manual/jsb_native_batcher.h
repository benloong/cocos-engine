/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
namespace se {
class State;
}

namespace cc::bindings {
bool borrowRootBatcher(se::State &state);
bool borrowLegacyRootBatcher(se::State &state);
}

bool register_native_batcher();
