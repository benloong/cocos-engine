/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "core/input/PointerEventDispatcher.h"
namespace cc {
// Default native node handling. JSB overrides only the compatibility hooks;
// hit testing, hover transitions and node propagation run without a VM.
// Touch listeners and adapters return false on failure so dispatch can restore
// the event and clear claims before the input host handles the error.
class NodePointerProcessor : public PointerEventDispatcher::Processor {
public:
    NodePointerProcessor(Node* node, PointerEventDispatcher& dispatcher) : Processor(node, true), _dispatcher(dispatcher) {}
    bool accepts(bool touch, bool& value) override;
    bool handle(PointerEvent& event, bool touch, bool& handled) override;
    bool cancel(PointerEvent& event) override;
    bool claims(PointerEventDispatcher::Claim operation, double id, size_t& index, bool& value) override;
private:
    bool deliver(PointerEvent& event, Node* target);
    bool handleTouch(PointerEvent& event, bool& handled);
    PointerEventDispatcher& _dispatcher;
};
} // namespace cc
