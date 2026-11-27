/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "core/input/PointerEvent.h"
#include "core/input/PointerPacketCache.h"
#include <vector>

namespace cc::input {
// Platform packets are copied before the OS callback returns. Conversion and
// delivery occur in Director's input slot, mouse batches before touch batches.
class PointerInput final {
public:
    enum class MouseType { DOWN, UP, MOVE, WHEEL, LEAVE, ENTER };
    enum class TouchType { START, MOVE, END, CANCEL };
    struct MousePacket {
        MouseType type{MouseType::MOVE};
        double x{0}, y{0}, deltaX{0}, deltaY{0}, wheelX{0}, wheelY{0};
        int button{0}; uint32_t windowId{0};
    };
    struct Contact { double id, x, y; double pageX{0}, pageY{0}; bool hasPageX{false}, hasPageY{false}; };
    struct TouchPacket { TouchType type{TouchType::START}; std::vector<Contact> contacts; uint32_t windowId{0}; };
    struct Environment {
        double height{0}, pixelRatio{1}, frameTime{0}, now{0}, touchTimeout{5000}, maxTouches{8};
        bool multiTouch{true}, simulateMouseTouch{false};
        double wheelFactorX{120}, wheelFactorY{120};
    };
    using ReadEnvironment = bool (*)(uint32_t, Environment&);
    using Deliver = bool (*)(PointerEvent&);
    // A binding can preserve live changed-touch array edits between iterations.
    using SelectTouch = bool (*)(PointerEvent&, size_t);
    struct TouchEntry { double id; Touch* touch; };
    using TouchTableObserver = void (*)(PointerInput&);
    struct MouseState { double x{0}, y{0}; bool pressed{false}, simulateMove{false}; };
    ~PointerInput();
    PointerInput() = default;
    PointerInput(const PointerInput&) = delete;
    PointerInput& operator=(const PointerInput&) = delete;
    // A source layer can visit the converted packet before selecting its input
    // callback; without one, the standalone native delivery path is unchanged.
    void configure(ReadEnvironment environment, Deliver deliver, SelectTouch select = nullptr, Deliver source = nullptr);
    bool simulateTouch(PointerEvent& mouse, const Environment& environment, Deliver batch = nullptr) { return simulate(mouse, environment, batch); }
    bool enqueueMouse(const MousePacket& packet) { return _mouse.push(packet); }
    bool enqueueTouch(const TouchPacket& packet) { return _touch.push(packet); }
    PointerPacketCache<MousePacket>& mouseCache() { return _mouse; }
    PointerPacketCache<TouchPacket>& touchCache() { return _touch; }
    bool pumpMouse();
    bool pumpTouch();
    bool dispatchMouse(const MousePacket& packet) { return _environment && _deliver && mouse(packet); }
    bool dispatchTouch(const TouchPacket& packet) { return _environment && _deliver && touch(packet); }
    MouseState mouseState() const { return {_previousX, _previousY, _pressed, _simulateMove}; }
    void setMouseState(const MouseState& state) { _previousX = state.x; _previousY = state.y; _pressed = state.pressed; _simulateMove = state.simulateMove; }
    Touch* getTouch(double id) const;
    Touch* getOrCreateTouch(double id, double x, double y, const Environment& environment);
    void releaseTouch(double id);
    const std::vector<TouchEntry>& touchEntries() const { return _touches; }
    void replaceTouches(const std::vector<TouchEntry>& entries);
    void setTouchTableObserver(TouchTableObserver observer) { _tableObserver = observer; }
    bool inTouchBatch() const { return _batchDepth != 0; }
    std::vector<Touch*> getAllTouches() const;
    size_t touchCount() const { return _touches.size(); }
    size_t mouseQueueSize() const { return _mouse.size(); }
    size_t touchQueueSize() const { return _touch.size(); }
    void reset();
private:
    struct BatchScope {
        PointerInput& owner;
        explicit BatchScope(PointerInput& input) : owner(input) { ++owner._batchDepth; }
        ~BatchScope() { --owner._batchDepth; owner.changedTouches(); }
    };
    void changedTouches() { if (_tableObserver) _tableObserver(*this); }
    bool mouse(const MousePacket& packet);
    bool touch(const TouchPacket& packet);
    bool simulate(PointerEvent& mouse, const Environment& environment, Deliver batchDeliver = nullptr);
    bool batch(PointerEvent& event);
    PointerPacketCache<MousePacket> _mouse;
    PointerPacketCache<TouchPacket> _touch;
    std::vector<TouchEntry> _touches; // Insertion order matches the former Map.
    TouchTableObserver _tableObserver{nullptr};
    size_t _batchDepth{0};
    ReadEnvironment _environment{nullptr}; Deliver _deliver{nullptr}; SelectTouch _select{nullptr}; Deliver _source{nullptr};
    double _previousX{0}, _previousY{0};
    bool _pressed{false}, _simulateMove{false};
};
} // namespace cc::input
