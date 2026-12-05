/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
****************************************************************************/

#include "2d/components/RichText.h"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include "2d/assets/SpriteFrame.h"
#include "2d/components/Label.h"
#include "2d/components/Sprite.h"
#include "2d/framework/UITransform.h"
#include "core/Director.h"
#include "core/component/NodeActivator.h"
#include "core/input/PointerEvent.h"
#include "core/input/PointerEventDispatcher.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(RichText, UIRenderer);
namespace {
void (*segmentDisposeCallback)(Node *) = nullptr;
void setSegmentActive(Node *node, bool active) {
    node->setActive(active);
    // The legacy renderer host and standalone native tests do not install a
    // scene runtime. Reuse the same lifecycle implementation in that host.
    if (!NodeActivator::getRuntime() && isObjectValid(node, true) && node->isActive() == active) {
        static NodeActivator standalone({[](Component *, bool) { return true; },
                                         [](Node *, bool) { return true; }});
        standalone.activateNode(node, active);
    }
}
Color literalColor(std::string value) {
    for (auto &ch : value)
        if (ch >= 'a' && ch <= 'z') ch -= 'a' - 'A';
    static const std::map<std::string, Color> names = {
        {"WHITE", Color(255, 255, 255, 255)}, {"GRAY", Color(127, 127, 127, 255)}, {"BLACK", Color(0, 0, 0, 255)}, {"TRANSPARENT", Color(0, 0, 0, 0)}, {"RED", Color(255, 0, 0, 255)}, {"GREEN", Color(0, 255, 0, 255)}, {"BLUE", Color(0, 0, 255, 255)}, {"CYAN", Color(0, 255, 255, 255)}, {"MAGENTA", Color(255, 0, 255, 255)}, {"YELLOW", Color(255, 255, 0, 255)}};
    const auto named = names.find(value);
    if (named != names.end()) return named->second;
    if (!value.empty() && value[0] == '#') value.erase(0, 1);
    if (value.size() == 3 || value.size() == 4) {
        std::string expanded;
        for (char ch : value) {
            expanded += ch;
            expanded += ch;
        }
        value = expanded;
    }
    if (value.size() == 6) value += "FF";
    if (value.find_first_not_of("0123456789ABCDEF") != std::string::npos) return Color(0, 0, 0, 0);
    char *end = nullptr;
    const auto parsed = std::strtoull(value.c_str(), &end, 16);
    const auto rgba = end == value.c_str() || *end ? 0U : static_cast<uint32_t>(parsed);
    return Color(static_cast<uint8_t>(rgba >> 24U), static_cast<uint8_t>(rgba >> 16U), static_cast<uint8_t>(rgba >> 8U), static_cast<uint8_t>(rgba));
}
} // namespace
struct RichText::Segment {
    Node *node{nullptr};
    UITransform *transform{nullptr};
    Label *label{nullptr};
    Sprite *sprite{nullptr};
    SpriteFrame *frame{nullptr};
    SpriteFrame::FrameChanged::EventID frameChanged;
    void bindFrame(SpriteFrame *value, RichText *owner) {
        if (value == frame) return;
        if (value) value->addRef();
        if (frame) {
            frame->off(frameChanged);
            frame->release();
        }
        frame = value;
        if (value) frameChanged = value->on<SpriteFrame::FrameChanged>([owner](SpriteFrame *) { owner->markRenderDirty(); });
    }
    uint32_t frameRevision{0};
    std::string handler;
    std::string param;
    explicit Segment(bool image) {
        node = new Node(image ? "RICHTEXT_Image_CHILD" : "RICHTEXT_CHILD");
        node->addRef();
        node->setActive(false);
        node->setHideFlags(CCObject::Flags::DONT_SAVE | CCObject::Flags::HIDE_IN_HIERARCHY);
        transform = node->addComponent<UITransform>();
        transform->addRef();
        transform->setAnchorPoint(0.F, 0.F);
        if (image) {
            sprite = node->addComponent<Sprite>();
            sprite->addRef();
            sprite->setUITransform(transform);
            sprite->setSizeMode(0);
            sprite->setType(1);
        } else {
            label = node->addComponent<Label>();
            label->addRef();
            label->setUITransform(transform);
            label->setHorizontalAlign(0);
            label->setOverflow(0);
            label->setEnableWrapText(false);
        }
    }
    bool isValid() const {
        auto *renderer = label ? static_cast<Component *>(label) : static_cast<Component *>(sprite);
        return isObjectValid(node, true) && isObjectValid(transform, true) && isObjectValid(renderer, true) && transform->getNode() == node && renderer->getNode() == node;
    }
    ~Segment() {
        bindFrame(nullptr, nullptr);
        node->removeFromParent();
        if (isObjectValid(node, true)) setSegmentActive(node, false);
        if (segmentDisposeCallback) {
            segmentDisposeCallback(node);
        }
        if (isObjectValid(node)) node->destroyImmediate();
        if (sprite) sprite->release();
        if (label) label->release();
        transform->release();
        node->release();
    }
};
// A raw-pointer batch also retires unpublished segments on reentrant exits.
// Node owns component lifecycle; these explicit references protect callbacks.
struct RichText::SegmentBatch {
    std::vector<Segment *> entries;
    ~SegmentBatch() {
        for (auto *segment : entries) delete segment;
    }
};
void RichText::setSegmentDisposeCallback(void (*callback)(Node *)) {
    segmentDisposeCallback = callback;
}
RichText::RichText() {
    _measureNode = new Node("RICHTEXT_Measure");
    _measureNode->addRef();
    _measureNode->setActive(false);
    _measureNode->setHideFlags(CCObject::Flags::DONT_SAVE | CCObject::Flags::HIDE_IN_HIERARCHY);
    _measureNode->addComponent<UITransform>();
    _measureLabel = _measureNode->addComponent<Label>();
}
RichText::~RichText() {
    observeTransform(nullptr);
    if (_font) _font->off(_fontChanged);
    if (_atlas) _atlas->off(_atlasChanged);
    Component::setNode(nullptr);
    clearSegments();
    if (_font) {
        _font->release();
        _font = nullptr;
    }
    if (_atlas) {
        _atlas->release();
        _atlas = nullptr;
    }
    _measureNode->destroyImmediate();
    _measureNode->release();
}
void RichText::onAttach() {
    _dirty = true;
    _observedNode = _node;
    _layerChanged = _node->on<Node::LayerChanged>([this](Node *, uint32_t) { markRenderDirty(); });
    // A move during rebuild defers layout until the new attachment can be observed.
    if (_updating) markRenderDirty();
}
void RichText::onDetach() {
    if (_touchNode) syncTouchListener(false);
    _renderActive = false;
    ++_attachmentVersion;
    UIRenderer::onDetach();
    if (_observedNode) _observedNode->off(_layerChanged);
    _observedNode = nullptr;
    observeTransform(nullptr);
    clearSegments();
}
namespace {
RichText::TouchListenerChange touchListenerChange{nullptr};
RichText::TouchCallbacks touchCallbacks{};
} // namespace
void RichText::setTouchListenerChange(TouchListenerChange callback) { touchListenerChange = callback; }
void RichText::setTouchCallbacks(TouchCallbacks callbacks) { touchCallbacks = callbacks; }
void RichText::syncTouchListener(bool enabled) {
    if (_listening == enabled) return;
    _listening = enabled;
    if (touchListenerChange) {
        touchListenerChange(this, enabled);
        return;
    }
    if (auto *node = _touchNode) {
        _touchNode = nullptr;
        if (auto *input = node->getRuntimeEventProcessor(false)) {
            input->listeners(false).off("touch-end", _touchSignal, reinterpret_cast<uintptr_t>(this));
            if (auto *service = input->getPointerDispatcher()) service->releaseNativeNode(node);
        }
    }
    if (!enabled || !_node) return;
    class Listener final : public RuntimeEventTarget::Listener {
    public:
        RichText *owner;
        bool invoke(const RuntimeEventTarget::Event &event) override {
            auto *rich = owner;
            const bool retained = rich->getRefCount() != 0;
            if (retained) rich->addRef();
            try {
                const bool result = rich->handleTouch(event);
                if (retained) rich->release();
                return result;
            } catch (...) {
                if (retained) rich->release();
                throw;
            }
        }
    };
    auto *listener = new Listener();
    listener->addRef();
    listener->owner = this;
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    listener->target = reinterpret_cast<uintptr_t>(this);
    _touchNode = _node;
    _touchSignal = listener->callback;
    auto *input = _node->getRuntimeEventProcessor();
    input->listeners(false).on("touch-end", listener);
    listener->release();
    auto *service = input->getPointerDispatcher();
    (service ? *service : Director::getInstance()->getPointerEvents()).retainNativeNode(_touchNode);
}
bool RichText::handleTouch(const RuntimeEventTarget::Event &payload) {
    if (!_listening || !_handleTouchEvent || !_node) return true;
    auto *event = payload.nodeEvent;
    if (!event) {
        if (auto *value = std::get_if<NodeEvent *>(&payload.arguments[0])) event = *value;
    }
    auto *pointer = event ? event->pointer : nullptr;
    double x, y;
    if (pointer && pointer->hasHitWorldPoint && !pointer->scriptCache && !event->scriptData) {
        x = pointer->hitWorldX;
        y = pointer->hitWorldY;
    } else if (RuntimeEventTarget::isNativeDispatch()) {
        return true;
    } else if (!touchCallbacks.location || !touchCallbacks.location(payload, x, y)) {
        return !touchCallbacks.location;
    }
    std::vector<std::pair<std::string, std::string>> hits;
    for (auto index : getHitSegments(static_cast<float>(x), static_cast<float>(y))) {
        hits.emplace_back(getSegmentClickHandler(index), getSegmentClickParam(index));
    }
    if (RuntimeEventTarget::isNativeDispatch()) {
        if (!hits.empty() && event) event->stopPropagation();
        return true;
    }
    if (!_node || !_listening || !_handleTouchEvent) return true;
    const auto owned = _node->getComponents();
    struct Components {
        std::vector<Component *> entries;
        void *script{nullptr};
        TouchCallbacks callbacks;
        ~Components() {
            if (callbacks.release) callbacks.release(script);
        }
    } components{{}, nullptr, touchCallbacks};
    components.entries.assign(owned.begin(), owned.end());
    if (!hits.empty() && components.callbacks.snapshot) components.script = components.callbacks.snapshot(components.entries);
    for (const auto &hit : hits) {
        if (event) event->stopPropagation();
        if (components.callbacks.stopPropagation && !components.callbacks.stopPropagation(payload)) return false;
        for (auto *component : components.entries) {
            if (!_listening || !_handleTouchEvent || !_node) return true;
            if (components.callbacks.invoke && !components.callbacks.invoke(components.script, component, hit.first, payload, hit.second)) return false;
        }
    }
    return true;
}
void RichText::setHandleTouchEvent(bool value) {
    _handleTouchEvent = value;
    syncTouchListener(value && _renderActive && !!(_objFlags & Flags::IS_ON_ENABLE_CALLED));
}
void RichText::invokeOnLoad() {
    _renderActive = false;
    if (!_node->getComponent<UITransform>()) _node->addComponent<UITransform>();
    if (_node && isObjectValid(this, true)) onAttach();
}
void RichText::invokeOnEnable() {
    onEnable();
    syncTouchListener(_renderActive && _handleTouchEvent && isEnabledInHierarchy());
}
void RichText::invokeOnDisable() {
    syncTouchListener(false);
    onDisable();
}
void RichText::releaseResources() {
    syncTouchListener(false);
    onDetach();
    setFontAsset(nullptr);
    setImageAtlas(nullptr);
    _measureLabel->setCacheMode(0);
}
void RichText::onEnable() {
    _renderActive = true;
    UIRenderer::onEnable();
    setSegmentsActive(true);
    updateLayout();
    if (!touchListenerChange) syncTouchListener(_handleTouchEvent && isEnabledInHierarchy());
}
void RichText::onDisable() {
    if (!touchListenerChange) syncTouchListener(false);
    _renderActive = false;
    UIRenderer::onDisable();
    setSegmentsActive(false);
}
void RichText::setSegmentsActive(bool active) {
    const auto attachment = _attachmentVersion;
    for (size_t i = 0; i < _segments.size(); ++i) {
        // Node activation can run listeners that rebuild or detach the segment list.
        auto *node = _segments[i]->node;
        node->addRef();
        try {
            setSegmentActive(node, active);
        } catch (...) {
            node->release();
            throw;
        }
        node->release();
        if (_attachmentVersion != attachment || _renderActive != active) return;
    }
}
void RichText::observeTransform(UITransform *transform) {
    if (transform == _transform) return;
    if (_transform) {
        _transform->off(_layoutChanged);
        _transform->off(_layoutDestroyed);
    }
    _transform = transform;
    if (!transform) return;
    _layoutChanged = transform->on<UITransform::LayoutChanged>([this](UITransform *layout) {
        if (_options.anchorX == layout->getAnchorX() && _options.anchorY == layout->getAnchorY()) return;
        // A child event can change the host anchor while its segments are being attached.
        _dirty = true;
        if (!_updating) markRenderDirty();
    });
    _layoutDestroyed = transform->on<UITransform::LayoutDestroyed>([this](UITransform *) { _transform = nullptr; _dirty = true; markRenderDirty(); });
}
void RichText::setUITransform(UITransform *transform) {
    observeTransform(transform);
    dirty();
}
void RichText::dirty() {
    _dirty = true;
    if (_node && _transform && _renderActive && _enabled && !_updating) updateLayout();
}
void RichText::setString(const std::string &value) {
    if (_string != value) {
        _string = value;
        dirty();
    }
}
void RichText::setFontSize(float value) {
    if (_options.fontSize != value) {
        _options.fontSize = value;
        dirty();
    }
}
void RichText::setLineHeight(float value) {
    if (_options.lineHeight != value) {
        _options.lineHeight = value;
        dirty();
    }
}
void RichText::setMaxWidth(float value) {
    if (_options.maxWidth != value) {
        _options.maxWidth = value;
        dirty();
    }
}
void RichText::setHorizontalAlign(int32_t value) {
    if (_options.horizontalAlign != value) {
        _options.horizontalAlign = value;
        dirty();
    }
}
void RichText::setVerticalAlign(int32_t value) {
    if (_verticalAlign != value) {
        _verticalAlign = value;
        dirty();
    }
}
void RichText::setFontFamily(const std::string &value) {
    if (_family != value) {
        _family = value;
        dirty();
    }
}
void RichText::setFontAsset(FontAsset *font) {
    if (_font == font) return;
    if (font) font->addRef();
    if (_font) {
        _font->off(_fontChanged);
        _font->release();
    }
    if (font) _fontChanged = font->on<FontAsset::FontChanged>([this](FontAsset *) { markRenderDirty(); });
    _font = font;
    _measureLabel->setFontAsset(font);
    for (auto &segment : _segments)
        if (segment->label) segment->label->setFontAsset(font);
    dirty();
}
void RichText::setImageAtlas(SpriteAtlas *atlas) {
    if (_atlas == atlas) return;
    if (atlas) atlas->addRef();
    if (_atlas) {
        _atlas->off(_atlasChanged);
        _atlas->release();
    }
    _atlas = atlas;
    if (atlas) _atlasChanged = atlas->on<SpriteAtlas::AtlasChanged>([this](SpriteAtlas *) { markRenderDirty(); });
    dirty();
}
void RichText::setCacheMode(int32_t value) {
    if (_cacheMode != value) {
        _cacheMode = value;
        dirty();
    }
}
void RichText::setFontColorRGBA(float r, float g, float b, float a) {
    _fontColor = Color(static_cast<uint8_t>(r), static_cast<uint8_t>(g), static_cast<uint8_t>(b), static_cast<uint8_t>(a));
    for (size_t i = 0; i < _segments.size(); ++i) {
        const auto &style = _spans[_layout.placements[i].spanIndex].style;
        if (_segments[i]->label && (!style || !style->color || style->color->empty())) _segments[i]->label->setColor(_fontColor);
    }
}
void RichText::configureLabel(Label &label, size_t spanIndex) {
    const auto &style = _spans[spanIndex].style;
    const float fontSize = style && style->size && *style->size != 0 && std::isfinite(*style->size) ? static_cast<float>(*style->size) : static_cast<float>(_options.fontSize);
    label.setFont(std::to_string(static_cast<int>(fontSize)) + "px " + _family);
    label.setFontAsset(_font);
    label.setFontSize(fontSize);
    label.setLineHeight(static_cast<float>(_options.lineHeight));
    label.setIsBold(style && style->bold);
    label.setIsItalic(style && style->italic);
    label.setIsUnderline(style && style->underline);
    label.setUnderlineHeight(2.F);
    label.setVerticalAlign(_verticalAlign);
    label.setCacheMode(_cacheMode);
    label.setColor(style && style->color && !style->color->empty() ? literalColor(*style->color) : _fontColor);
    label.setEnableOutline(style && style->outline.has_value());
    label.setOutlineWidth(style && style->outline ? static_cast<float>(style->outline->width) : 0.F);
    if (style && style->outline) label.setOutlineColor(literalColor(style->outline->color));
}
RichText::Segment *RichText::acquire(bool image) {
    auto &pool = image ? _imagePool : _labelPool;
    while (!pool.empty()) {
        auto *segment = pool.back();
        pool.pop_back();
        if (segment->isValid() && !segment->node->getParent()) return segment;
        delete segment;
    }
    return new Segment(image);
}
void RichText::recycle(Segment *segment) {
    SegmentBatch retired{{segment}};
    const auto attachment = _attachmentVersion;
    segment->node->removeFromParent();
    if (_attachmentVersion != attachment || !segment->isValid() || segment->node->getParent()) return;
    setSegmentActive(segment->node, false);
    if (_attachmentVersion != attachment || !segment->isValid() || segment->node->getParent()) return;
    if (segment->label) {
        segment->label->setString("");
        segment->label->setFontAsset(nullptr);
        segment->label->setCacheMode(0);
        segment->label->updateRenderData();
    } else
        segment->sprite->clearFrame();
    segment->bindFrame(nullptr, this);
    segment->handler.clear();
    segment->param.clear();
    auto &pool = segment->sprite ? _imagePool : _labelPool;
    if (pool.size() < (segment->sprite ? 10U : 20U)) {
        pool.push_back(segment);
        retired.entries.clear();
    }
}
void RichText::clearSegments() {
    // Node removal can invoke listeners. Publish the empty state first.
    SegmentBatch retired;
    retired.entries.swap(_segments);
    retired.entries.insert(retired.entries.end(), _labelPool.begin(), _labelPool.end());
    retired.entries.insert(retired.entries.end(), _imagePool.begin(), _imagePool.end());
    _labelPool.clear();
    _imagePool.clear();
    _layout = {};
    _spans.clear();
    _dirty = true;
}
void RichText::synchronizeDependencies() {
    if ((_font && _fontRevision != _font->getRevision()) || (_atlas && _atlasRevision != _atlas->getRevision())) _dirty = true;
    if (_transform && (_options.anchorX != _transform->getAnchorX() || _options.anchorY != _transform->getAnchorY())) _dirty = true;
    if (_node && _layer != _node->getLayer()) _dirty = true;
    for (const auto &segment : _segments)
        if (segment->frame && segment->frameRevision != segment->frame->getRevision()) _dirty = true;
}
void RichText::updateLayout() {
    if (!_node || !_renderActive || !_enabled || _updating) return;
    auto *attached = static_cast<UITransform *>(_node->getUIComponent(UITransform::TYPE_ID));
    if (attached != _transform) {
        observeTransform(attached);
        _dirty = true;
    }
    if (!_transform) {
        if (!_segments.empty()) clearSegments();
        return;
    }
    synchronizeDependencies();
    if (!_dirty) return;
    _updating = true;
    do {
        // Parenting a segment can notify user code, which can invalidate this layout.
        _dirty = false;
        rebuildLayout();
    } while (_dirty && _node && _transform && _renderActive && _enabled);
    // Publish the completed layout before the size callback runs user code.
    _updating = false;
    if (_transform && _renderActive && _enabled) {
        _transform->setContentSize(static_cast<float>(_layout.width), static_cast<float>(_layout.height));
    }
}

void RichText::rebuildLayout() {
    const auto attachment = _attachmentVersion;
    _spans = RichTextParser::parse(_string);
    _options.anchorX = _transform->getAnchorX();
    _options.anchorY = _transform->getAnchorY();
    _layer = _node->getLayer();
    _layout = RichTextLayout::build(
        _spans, _options, [this](size_t index, const std::string &text) {
        configureLabel(*_measureLabel, index);
        const auto size = _measureLabel->measureUnwrappedTextPrecise(text);
        return RichTextExtent{size[0], size[1]}; }, [this](const std::string &name) -> std::optional<RichTextExtent> {
        auto *frame = _atlas ? _atlas->getSpriteFrame(name) : nullptr;
        return frame ? std::make_optional(RichTextExtent{frame->getRectWidth(), frame->getRectHeight()}) : std::nullopt; });
    SegmentBatch previous;
    previous.entries.swap(_segments);
    const auto previousCount = previous.entries.size();
    for (size_t i = 0; i < _layout.placements.size(); ++i) {
        const auto &placement = _layout.placements[i];
        Segment *segment;
        size_t slot = i;
        if (i < previousCount && bool(previous.entries[i]->sprite) == placement.image && previous.entries[i]->isValid() && previous.entries[i]->node->getParent() == _node)
            segment = previous.entries[i];
        else {
            segment = acquire(placement.image);
            slot = previous.entries.size();
            previous.entries.push_back(segment);
        }
        const auto &style = _spans[placement.spanIndex].style;
        segment->handler.clear();
        segment->param.clear();
        if (style && style->event) {
            const auto handler = style->event->find("click"), param = style->event->find("param");
            if (handler != style->event->end()) segment->handler = handler->second;
            if (param != style->event->end()) segment->param = param->second;
        }
        if (segment->label) {
            configureLabel(*segment->label, placement.spanIndex);
            segment->label->setString(placement.text);
        } else {
            segment->bindFrame(_atlas && style && style->src ? _atlas->getSpriteFrame(*style->src) : nullptr, this);
            segment->frameRevision = segment->frame ? segment->frame->getRevision() : 0;
            segment->sprite->setFrame(segment->frame);
        }
        const float x = static_cast<float>(placement.x);
        const float y = static_cast<float>(placement.y);
        const float anchor = static_cast<float>(placement.anchorY);
        segment->transform->setContentSize(static_cast<float>(placement.width), static_cast<float>(placement.height));
        if (_attachmentVersion != attachment) return;
        if (!segment->isValid()) {
            _dirty = true;
            return;
        }
        segment->transform->setAnchorPoint(0.F, anchor);
        segment->node->setLayer(_layer);
        if (_attachmentVersion != attachment) return;
        segment->node->setParent(_node);
        if (_attachmentVersion != attachment) return;
        if (!segment->isValid() || segment->node->getParent() != _node) {
            _dirty = true;
            return;
        }
        segment->node->setSiblingIndex(static_cast<int>(i));
        // Parenting creates a JS wrapper through ChildAdded when needed. Apply
        // position afterwards so its native transform callback updates JS caches.
        segment->node->setPosition(x, y, 0.F);
        setSegmentActive(segment->node, _renderActive && _enabled);
        if (_attachmentVersion != attachment) return;
        if (!segment->isValid() || segment->node->getParent() != _node) {
            _dirty = true;
            return;
        }
        _segments.push_back(segment);
        previous.entries[slot] = nullptr;
    }
    for (auto &segment : previous.entries) {
        auto *retired = segment;
        segment = nullptr;
        if (retired) recycle(retired);
        if (_attachmentVersion != attachment) return;
    }
    _fontRevision = _font ? _font->getRevision() : 0;
    _atlasRevision = _atlas ? _atlas->getRevision() : 0;
}
std::string RichText::getSegmentClickHandler(uint32_t index) const { return index < _segments.size() ? _segments[index]->handler : ""; }
std::string RichText::getSegmentClickParam(uint32_t index) const { return index < _segments.size() ? _segments[index]->param : ""; }
std::vector<uint32_t> RichText::getHitSegments(float worldX, float worldY) {
    std::vector<uint32_t> hits;
    if (!_renderActive || !_enabled || !_node) return hits;
    updateLayout();
    for (uint32_t i = 0; i < _segments.size(); ++i) {
        const auto &segment = _segments[i];
        if (!segment->handler.empty() && segment->transform->getBoundingBoxToWorld().containsPoint(Vec2(worldX, worldY))) hits.push_back(i);
    }
    return hits;
}

bool RichText::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!UIRenderer::copyCloneState(value, context)) return false;
    auto &target = static_cast<RichText &>(value);
    target._handleTouchEvent = _handleTouchEvent;
    target._options = _options;
    target._string = _string;
    target._family = _family;
    target._fontColor = _fontColor;
    target._verticalAlign = _verticalAlign;
    target._cacheMode = _cacheMode;
    target.setFontAsset(_font);
    target.setImageAtlas(_atlas);
    return true;
}
bool RichText::ownsCloneRuntimeChild(const Node *node) const {
    for (auto *segment : _segments)
        if (segment->node == node) return true;
    return false;
}

Component *RichText::createCloneInstance() const { return Component::create<RichText>(); }
} // namespace cc
