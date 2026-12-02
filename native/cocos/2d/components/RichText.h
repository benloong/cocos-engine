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

#pragma once
#include "2d/assets/Font.h"
#include "2d/assets/SpriteAtlas.h"
#include "2d/framework/UIComponentType.h"
#include "2d/framework/UIRenderer.h"
#include "2d/framework/UITransform.h"
#include "2d/renderer/RichTextLayout.h"
#include "core/event/RuntimeEventTarget.h"
#include "core/scene-graph/Node.h"
#include "math/Color.h"

namespace cc {
class Label;
class Sprite;
class UITransform;

/** Native parser, layout and Label/Sprite segment ownership for RichText. */
class RichText final : public UIRenderer {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(RichText)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::RichText);
    RichText();
    ~RichText() override;
#ifndef SWIG
    // Legacy script-driven Node cleanup; components use normal Node ownership.
    static void setSegmentDisposeCallback(void (*callback)(Node *));
#endif
    uint32_t getTypeId() const override { return TYPE_ID; }
    void onAttach() override;
    void onDetach() override;
    void onEnable() override;
    void onDisable() override;
    const std::string &getString() const { return _string; }
    float getFontSize() const { return static_cast<float>(_options.fontSize); }
    float getLineHeight() const { return static_cast<float>(_options.lineHeight); }
    float getMaxWidth() const { return static_cast<float>(_options.maxWidth); }
    int32_t getHorizontalAlign() const { return _options.horizontalAlign; }
    int32_t getVerticalAlign() const { return _verticalAlign; }
    int32_t getCacheMode() const { return _cacheMode; }
    const std::string &getFontFamily() const { return _family; }
    const Color &getFontColor() const { return _fontColor; }
    SpriteAtlas *getImageAtlas() const { return _atlas; }
    FontAsset *getFontAsset() const { return _font; }
    bool getHandleTouchEvent() const { return _handleTouchEvent; }
    void setHandleTouchEvent(bool value);
#ifndef SWIG
    using TouchListenerChange = void (*)(RichText *, bool);
    static void setTouchListenerChange(TouchListenerChange callback);
    struct TouchCallbacks {
        bool (*location)(const RuntimeEventTarget::Event &, double &, double &);
        bool (*stopPropagation)(const RuntimeEventTarget::Event &);
        void *(*snapshot)(const std::vector<Component *> &);
        void (*release)(void *);
        bool (*invoke)(void *, Component *, const std::string &, const RuntimeEventTarget::Event &, const std::string &);
    };
    static void setTouchCallbacks(TouchCallbacks callbacks);
    void setTouchListening(bool enabled) { syncTouchListener(enabled); }
    bool handleTouch(const RuntimeEventTarget::Event &event);
#endif
    void setUITransform(UITransform *transform);
    void setString(const std::string &value);
    void setFontSize(float value);
    void setLineHeight(float value);
    void setMaxWidth(float value);
    void setHorizontalAlign(int32_t value);
    void setVerticalAlign(int32_t value);
    void setFontFamily(const std::string &value);
    void setFontAsset(FontAsset *font);
    void setImageAtlas(SpriteAtlas *atlas);
    void setCacheMode(int32_t value);
    void setFontColorRGBA(float r, float g, float b, float a);
    void updateLayout();
    std::string getSegmentClickHandler(uint32_t index) const;
    std::string getSegmentClickParam(uint32_t index) const;
    std::vector<uint32_t> getHitSegments(float worldX, float worldY);
    const RichTextLayoutResult &getLayout() const { return _layout; }

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    int32_t getExecutionOrder() const override { return 110; }
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE; }
    void invokeOnLoad() override;
    void invokeOnEnable() override;
    void invokeOnDisable() override;
    void releaseResources() override;
    void syncTouchListener(bool enabled);
    bool _handleTouchEvent{true};
    bool _listening{false};
    Node *_touchNode{nullptr};
    uint64_t _touchSignal{0};
    bool _renderActive{false};
    bool ownsCloneRuntimeChild(const Node *node) const override;
    struct Segment;
    struct SegmentBatch;
    void dirty();
    void rebuildLayout();
    void updateRenderer() override {
        clearRenderDirty();
        updateLayout();
    }
    void onUITransformChanged() override { markRenderDirty(); }
    void observeTransform(UITransform *transform);
    UITransform::LayoutChanged::EventID _layoutChanged;
    UITransform::LayoutDestroyed::EventID _layoutDestroyed;
    Node::LayerChanged::EventID _layerChanged;
    Node *_observedNode{nullptr};
    FontAsset::FontChanged::EventID _fontChanged;
    SpriteAtlas::AtlasChanged::EventID _atlasChanged;
    void clearSegments();
    void setSegmentsActive(bool active);
    void configureLabel(Label &label, size_t spanIndex);
    void synchronizeDependencies();
    Segment *acquire(bool image);
    void recycle(Segment *segment);
    UITransform *_transform{nullptr};
    FontAsset *_font{nullptr};
    SpriteAtlas *_atlas{nullptr};
    Node *_measureNode{nullptr};
    Label *_measureLabel{nullptr};
    std::vector<Segment *> _segments;
    std::vector<Segment *> _labelPool;
    std::vector<Segment *> _imagePool;
    std::vector<RichTextSpan> _spans;
    RichTextLayoutResult _layout;
    RichTextLayoutOptions _options;
    std::string _string{"<color=#00ff00>Rich</color><color=#0fffff>Text</color>"};
    std::string _family{"Arial"};
    Color _fontColor{255, 255, 255, 255};
    int32_t _verticalAlign{0};
    int32_t _cacheMode{0};
    uint32_t _fontRevision{0};
    uint32_t _atlasRevision{0};
    uint32_t _layer{0};
    uint32_t _attachmentVersion{0};
    bool _dirty{true};
    bool _updating{false};
};
} // namespace cc
