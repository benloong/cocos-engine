/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <vector>
#include "2d/geometry/GraphicsGeometry.h"
#include "2d/renderer/RenderEntity.h"

namespace cc {
class Material;

// Private submission storage shared by Graphics and Mask, without a Component
// identity, lifecycle, material slots, Node registration, or script binding.
class GraphicsMesh final {
public:
    GraphicsMesh();
    ~GraphicsMesh();
    GraphicsMesh(const GraphicsMesh &) = delete;
    GraphicsMesh &operator=(const GraphicsMesh &) = delete;
    RenderEntity *getEntity() const { return _entity; }
    void clear();
    void rebuild(const GraphicsGeometry &geometry);
    void submit(Material *material);

private:
    struct Chunk {
        std::vector<float> vertices;
        std::vector<uint16_t> indices;
        RenderDrawInfo draw;
    };
    RenderEntity *_entity;
    std::vector<Chunk *> _chunks;
};
} // namespace cc
