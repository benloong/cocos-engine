/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/scene-graph/NodeCloneProgram.h"

#include <vector>

namespace cc {
bool NodeCloneProgram::execute(const Schema &schema, const Adapter &adapter, uint32_t root) {
    if (!schema.objects || schema.objects > UINT32_MAX || root >= schema.objects || !schema.fields || !adapter.construct || !adapter.prepare || !adapter.assign) return false;
    std::vector<bool> constructed(schema.objects, false);
    struct Frame {
        uint32_t object;
        uint32_t field{0};
        uint32_t member{0};
        bool prepared{false};
    };
    std::vector<Frame> frames;
    const auto construct = [&](uint32_t index) {
        if (index >= schema.objects || !adapter.construct(adapter.data, index)) return false;
        constructed[index] = true;
        frames.push_back({index});
        return true;
    };
    if (!construct(root)) return false;
    while (!frames.empty()) {
        auto &frame = frames.back();
        const auto fields = schema.fields(schema.data, frame.object);
        if (fields > UINT32_MAX || frame.field > fields) return false;
        if (frame.field == fields) {
            frames.pop_back();
            continue;
        }
        if (!frame.prepared) {
            if (!adapter.prepare(adapter.data, frame.object, frame.field)) return false;
            frame.prepared = true;
        }
        const auto members = schema.members ? schema.members(schema.data, frame.object, frame.field) : 1;
        if (members > UINT32_MAX || frame.member >= members) return false;
        const auto reference = schema.reference ? schema.reference(schema.data, frame.object, frame.field, frame.member) : NO_REFERENCE;
        if (reference != NO_REFERENCE) {
            if (reference >= schema.objects) return false;
            if (!constructed[reference]) {
                if (!construct(reference)) return false;
                continue;
            }
        }
        if (!adapter.assign(adapter.data, frame.object, frame.field, frame.member)) return false;
        if (++frame.member < members) continue;
        ++frame.field;
        frame.member = 0;
        frame.prepared = false;
    }
    return true;
}
} // namespace cc
