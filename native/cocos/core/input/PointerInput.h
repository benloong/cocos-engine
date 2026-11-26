/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "core/input/PointerEvent.h"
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
    struct Contact { double id, x, y; };
    struct TouchPacket { TouchType type; std::vector<Contact> contacts; uint32_t windowId; };
    struct Environment {
        double height{0}, pixelRatio{1}, frameTime{0}, now{0}, touchTimeout{5000};
        bool multiTouch{true}, simulateMouseTouch{false};
        double wheelFactorX{120}, wheelFactorY{120};
    };
    using ReadEnvironment = bool (*)(uint32_t, Environment&);
    using Deliver = bool (*)(PointerEvent&);
    // A binding can preserve live changed-touch array edits between iterations.
    using SelectTouch = bool (*)(PointerEvent&, size_t);
    ~PointerInput();
    PointerInput() = default;
    PointerInput(const PointerInput&) = delete;
    PointerInput& operator=(const PointerInput&) = delete;
    void configure(ReadEnvironment environment, Deliver deliver, SelectTouch select = nullptr);
    void enqueueMouse(const MousePacket& packet) { _mouse.push_back(packet); }
    void enqueueTouch(const TouchPacket& packet) { _touch.push_back(packet); }
    bool pumpMouse();
    bool pumpTouch();
    Touch* getTouch(double id) const;
    Touch* getOrCreateTouch(double id, double x, double y, const Environment& environment);
    void releaseTouch(double id);
    std::vector<Touch*> getAllTouches() const;
    size_t touchCount() const { return _touches.size(); }
    size_t mouseQueueSize() const { return _mouse.size(); }
    size_t touchQueueSize() const { return _touch.size(); }
    void reset();
private:
    struct Entry { double id; Touch* touch; };
    bool mouse(const MousePacket& packet);
    bool touch(const TouchPacket& packet);
    bool simulate(PointerEvent& mouse, const Environment& environment);
    bool batch(PointerEvent& event);
    std::vector<MousePacket> _mouse;
    std::vector<TouchPacket> _touch;
    std::vector<Entry> _touches; // Insertion order matches the former Map.
    ReadEnvironment _environment{nullptr}; Deliver _deliver{nullptr}; SelectTouch _select{nullptr};
    double _previousX{0}, _previousY{0};
    bool _pressed{false}, _simulateMove{false};
};
} // namespace cc::input
