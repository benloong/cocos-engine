/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "2d/renderer/GraphicsMesh.h"
#include "core/assets/Material.h"

namespace cc {
GraphicsMesh::GraphicsMesh() : _entity(new RenderEntity(RenderEntityType::DYNAMIC)) {
    _entity->addRef();
    _entity->setUseLocal(true);
    _entity->setFillColorType(FillColorType::VERTEX);
}
GraphicsMesh::~GraphicsMesh() {
    clear();
    _entity->setNode(nullptr);
    _entity->setRenderTransform(nullptr);
    _entity->release();
}
void GraphicsMesh::clear() {
    _entity->clearDynamicRenderDrawInfos();
    for (auto *chunk : _chunks) delete chunk;
    _chunks.clear();
}
void GraphicsMesh::rebuild(const GraphicsGeometry &geometry) {
    _entity->clearDynamicRenderDrawInfos();
    const auto &vertices = geometry.getVertices();
    const auto &indices = geometry.getIndices();
    std::vector<uint32_t> slots(vertices.size()), generation(vertices.size(), 0);
    uint32_t stamp = 0;
    size_t used = 0;
    Chunk *chunk = nullptr;
    const auto next = [&]() {
        if (used == _chunks.size()) {
            auto *created = new Chunk();
            try {
                _chunks.push_back(created);
            } catch (...) {
                delete created;
                throw;
            }
        }
        chunk = _chunks[used++];
        chunk->vertices.clear();
        chunk->indices.clear();
        ++stamp;
    };
    for (size_t i = 0; i + 2 < indices.size(); i += 3) {
        if (!chunk || chunk->vertices.size() / 8 + 3 > 65535) next();
        for (size_t j = i; j < i + 3; ++j) {
            const auto index = indices[j];
            if (generation[index] != stamp) {
                generation[index] = stamp;
                slots[index] = static_cast<uint32_t>(chunk->vertices.size() / 8);
                const auto &vertex = vertices[index];
                chunk->vertices.insert(chunk->vertices.end(), vertex.begin(), vertex.end());
            }
            chunk->indices.push_back(static_cast<uint16_t>(slots[index]));
        }
    }
    while (_chunks.size() > used) {
        delete _chunks.back();
        _chunks.pop_back();
    }
    for (auto *item : _chunks) item->draw.markMeshDirty(true, true);
}
void GraphicsMesh::submit(Material *material) {
    _entity->clearDynamicRenderDrawInfos();
    for (auto *item : _chunks) {
        auto &draw = item->draw;
        draw.setDrawInfoType(static_cast<uint32_t>(RenderDrawInfoType::COMP));
        draw.setIsMeshBuffer(true);
        draw.setStride(8);
        draw.setVbCount(static_cast<uint32_t>(item->vertices.size() / 8));
        draw.setIbCount(static_cast<uint32_t>(item->indices.size()));
        draw.setVDataBuffer(item->vertices.data());
        draw.setIDataBuffer(item->indices.data());
        draw.setMaterial(material);
        draw.setDataHash(0);
        if (material) _entity->addDynamicRenderDrawInfo(&draw);
    }
}
} // namespace cc
