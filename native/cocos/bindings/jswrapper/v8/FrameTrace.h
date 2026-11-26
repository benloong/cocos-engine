// Windows/V8 diagnostic players only. No script-visible binding.
#pragma once

#include <v8.h>

namespace se::frameTrace {
void install(v8::Isolate *isolate);
void recordCall(v8::Isolate *isolate, v8::Local<v8::Object> target);
void recordDispatch(const char *target);
void executionCheckpoint(const char *kind);
} // namespace se::frameTrace
