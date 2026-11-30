// Test player diagnostics only; never included in the engine binding surface.
#pragma once
#include <fstream>
#include "v8-profiler.h"

namespace component_perf {
class HeapSnapshotStream final : public v8::OutputStream {
public:
    explicit HeapSnapshotStream(const std::string& path) : _stream(path, std::ios::binary) {}
    WriteResult WriteAsciiChunk(char* data, int size) override {
        _stream.write(data, size);
        return _stream ? kContinue : kAbort;
    }
    void EndOfStream() override { _stream.flush(); }
    bool good() const { return _stream.good(); }

private:
    std::ofstream _stream;
};
static bool saveNativeHeapSnapshot(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isString()) return false;
    HeapSnapshotStream stream(state.args()[0].toString());
    if (!stream.good()) return false;
    auto* profiler = v8::Isolate::GetCurrent()->GetHeapProfiler();
    const auto* snapshot = profiler->TakeHeapSnapshot();
    if (!snapshot) return false;
    snapshot->Serialize(&stream, v8::HeapSnapshot::kJSON);
    const_cast<v8::HeapSnapshot*>(snapshot)->Delete();
    state.rval().setBoolean(stream.good());
    return true;
}
SE_BIND_FUNC(saveNativeHeapSnapshot)
} // namespace component_perf
