/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include <cstdint>
#include <map>
#include <string>
#include <vector>
#include "base/Ptr.h"
#include "base/RefCounted.h"
#include "core/input/PointerEvent.h"

namespace cc {
class Node;
// Registry and dispatch order shared by native pointer handlers and the
// transitional JSB handlers. Event data is borrowed for synchronous dispatch.
class PointerEventDispatcher final {
public:
    using Event = PointerEvent;
    enum class Claim { EMPTY,
                       FIND,
                       ADD,
                       REMOVE,
                       CLEAR };
    class Processor : public RefCounted {
    public:
        explicit Processor(Node* node);
        ~Processor() override;
        Node* node() const { return _node; }
        double cachedCameraPriority{0};
        size_t cachedTreeOrder{0};
        size_t cachedSortOrder{0};
        virtual bool enabled() const;
        virtual bool isScriptAdapter() const { return false; }
        virtual bool accepts(bool touch, bool& value) = 0;
        virtual bool refreshPriority();
        virtual bool handle(Event& event, bool touch, bool& handled) = 0;
        virtual bool cancel(Event& event) = 0;
        // Native processors use the owned vector. JSB can adapt the existing
        // script array until the remaining touch payload/state migration.
        virtual bool claims(Claim operation, double id, size_t& index, bool& value);

    private:
        friend class NodePointerProcessor;
        friend class PointerEventDispatcher;
        Processor(Node* node, bool routesNodeEvents);
        Node* _node;
        bool _retained;
        const bool _routesNodeEvents;
        std::vector<double> _claimed;
    };
    ~PointerEventDispatcher();
    static PointerEventDispatcher &getInstance();
    PointerEventDispatcher() = default;
    PointerEventDispatcher(const PointerEventDispatcher&) = delete;
    PointerEventDispatcher& operator=(const PointerEventDispatcher&) = delete;
    void add(Processor* processor);
    void remove(Processor* processor);
    void removeNode(Node* node);
    // Native controls share one fallback route. An existing adapted processor
    // takes over delivery while the node retains its touch/hover state.
    void retainNativeNode(Node* node);
    void releaseNativeNode(Node* node);
    bool hasNativeNode(Node* node) const;
    void markDirty() { _dirty = true; }
    bool sort();
    bool dispatch(Event& event, bool& nextDispatcher);
    bool removeClaimed(size_t begin, double id);
    void flush();
    void onThrowException() { _depth = 0; }
    void clear();
    Node* hovered() const { return _hovered; }
    void setHovered(Node* node);
    void setHoverObserver(void (*callback)(Node*)) { _hoverObserver = callback; }
    int depth() const { return _depth; }
    bool dirty() const;
    const std::vector<Processor*>& list(unsigned which = 0) const;

private:
    static bool contains(const std::vector<Processor*>& list, Processor* processor);
    static void append(std::vector<Processor*>& list, Processor* processor);
    static void erase(std::vector<Processor*>& list, Processor* processor);
    static int compare(Processor* left, Processor* right);
    void detachIfUnused(Node* node);
    void syncNativeNode(Node* node);
    Processor* dispatchProcessor(Processor* processor) const;
    bool touch(Event& event, bool& nextDispatcher);
    bool mouse(Event& event, bool& nextDispatcher);
    std::vector<Processor*> _processors, _add, _remove;
    struct NativeNode {
        size_t registrations{0};
        // One owned reference, including while an adapted route is active.
        IntrusivePtr<Processor> processor;
    };
    std::map<Node*, NativeNode> _nativeNodes;
    bool _syncingNative{false};
    int _depth{0};
    bool _dirty{false};
    bool _sortedNativeOnly{false};
    uint64_t _revision{0};
    Node* _hovered{nullptr};
    bool _hoverRetained{false};
    void (*_hoverObserver)(Node*){nullptr};
};
} // namespace cc
