/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
namespace se { class Object; }
bool register_input_frame(se::Object* directorClass);
bool bind_input_frame(se::Object* owner, se::Object* mouse, se::Object* touch);
bool dispatch_input_frame();
bool clear_input_frame_events();
