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
#include <array>
#include "2d/framework/UIComponentType.h"

#include <string>

#include "2d/assets/BitmapFont.h"
#include "2d/assets/SpriteFrame.h"
#include "2d/framework/UIRenderer.h"
#include "2d/framework/UITransform.h"
#include "2d/renderer/RenderEntity.h"
#include "2d/renderer/SpriteGeometry.h"
#include "base/Ptr.h"
#include "math/Color.h"

namespace cc {

class Texture2D;
class LetterAtlas;
class SpriteFrame;
class UITransform;

/**
 * M3 native Label vertical slice.
 *
 * TTF text is measured/laid out by the platform Canvas delegate, uploaded to a
 * Texture2D, and submitted through Label-owned render data. The JS Label shell owns
 * serialization and forwards the public API.
 */
class Label final : public UIRenderer {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(Label)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::Label);

    Label();
    ~Label() override;

    uint32_t getTypeId() const override { return TYPE_ID; }

    void setNode(Node *node) override;
    void setUITransform(UITransform *transform);

    void setString(const std::string &text);
    const std::string &getString() const { return _string; }

    const std::string &getFontFamily() const { return _fontFamily; }
    void setFontFamily(const std::string &family);
    FontAsset *getFontAsset() const { return _fontAsset.get(); }
    bool isUsingSystemFont() const { return _useSystemFont; }
    void setUseSystemFont(bool enabled);
    float getFontSize() const { return _fontSize; }
    float getLineHeight() const { return _lineHeight; }
    bool getEnableWrapText() const { return _wrap; }
    int32_t getHorizontalAlign() const { return _hAlign; }
    int32_t getVerticalAlign() const { return _vAlign; }
    int32_t getOverflow() const { return _overflow; }
    bool getIsBold() const { return _isBold; }
    bool getIsItalic() const { return _isItalic; }
    bool getIsUnderline() const { return _isUnderline; }
    float getSpacingX() const { return _spacingX; }
    bool getEnableOutline() const { return _enableOutline; }
    float getOutlineWidth() const { return _outlineWidth; }
    bool getEnableShadow() const { return _enableShadow; }
    float getShadowBlur() const { return _shadowBlur; }
    float getUnderlineHeight() const { return _underlineHeight; }

    void setFont(const std::string &font);
    void setFontAsset(FontAsset *font);
    void setFontSize(float size);
    double getActualFontSize() const { return _actualFontSize; }
    void setActualFontSize(double size) { _actualFontSize = size; }
    void setUnderlineHeight(float height) {
        if (_underlineHeight != height) {
            _underlineHeight = height;
            markRenderDirty();
        }
    }
    void setIsBold(bool bold) {
        if (_isBold != bold) {
            _isBold = bold;
            updateFont();
            markRenderDirty();
        }
    }
    void setIsItalic(bool italic) {
        if (_isItalic != italic) {
            _isItalic = italic;
            updateFont();
            markRenderDirty();
        }
    }
    void setIsUnderline(bool underline) {
        if (_isUnderline != underline) {
            _isUnderline = underline;
            markRenderDirty();
        }
    }
    void setLineHeight(float height);
    void setEnableWrapText(bool wrap);
    void setOverflow(int32_t overflow);
    void setHorizontalAlign(int32_t align);
    void setVerticalAlign(int32_t align);
    void setSpacingX(float spacing);
    void setCacheMode(int32_t mode);
    int32_t getCacheMode() const { return _cacheMode; }
    void setEnableOutline(bool enable);
    void setOutlineColor(const Color &color);
    void setOutlineWidth(float width);
    void setEnableShadow(bool enable);
    void setShadowColor(const Color &color);
    void setShadowBlur(float blur);
    void setShadowOffset(float x, float y);
    const Color &getOutlineColor() const { return _outlineColor; }
    const Color &getShadowColor() const { return _shadowColor; }
    float getShadowOffsetX() const { return _shadowOffsetX; }
    float getShadowOffsetY() const { return _shadowOffsetY; }
    SpriteFrame *getTTFSpriteFrame() const { return _ttfFrame.get(); }
    Texture2D *getLetterTexture();
    void setLetterTexture(Texture2D *texture);
    void destroyTTFSpriteFrame();
    void updateRenderData();
    void updateRenderData(bool force);
    Size measureUnwrappedText(const std::string &text);
    float getContentWidth() const { return _lastContentWidth; }
    double getTTFContentWidth() const { return _ttfContentWidth; }
    void setTTFContentWidth(double width) { _ttfContentWidth = width; }
    float getContentHeight() const { return _lastContentHeight; }
    RenderEntity *getRenderEntity() const override { return _entity; } // borrowed while this Label is alive

    void setColor(const Color &color) override;
    void setColorRGBA(float r, float g, float b, float a);
    void setEntityColorRGBA(float r, float g, float b, float a);
    void setMaterial(Material *material);
    void setPriority(int32_t priority);
    void setEnabled(bool enabled) override;

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    void onWorldTransformDirty() override {
        _meshDirty = true;
        markRenderDirty(COLOR);
    }
    int32_t getExecutionOrder() const override { return 110; }
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE; }
    void invokeOnLoad() override;
    void releaseResources() override;
    void onEnable() override;
    void onDisable() override;
    void updateRenderer() override;
    void setRenderFrame(SpriteFrame *frame);
    void bindRenderTexture(TextureBase *texture);
    void setRenderColor(const Color &color);
    void prepareRenderData();
    void updateFont();
    friend class RichText;
    std::array<double, 2> measureUnwrappedTextPrecise(const std::string &text);
    bool hasTextShadow() const;
    std::array<double, 2> getTextStyleExtent() const;
    void onMaterialChanged() override;
    void rebuildTexture();
    void ensureTTFFrame();
    std::string fontDescription(float size) const;
    float shrinkFontSize(float width, float height) const;
    void onUITransformChanged() override;
    void onAttach() override;
    void onDetach() override;
    void syncFontAsset();
    void bindBitmapAtlas(SpriteFrame *atlas);
    void bindBitmapTexture(TextureBase *texture);
    FontAsset::FontChanged::EventID _fontChanged;
    SpriteFrame::FrameChanged::EventID _atlasChanged;
    TextureBase::RenderDataChanged::EventID _atlasTextureChanged;
    IntrusivePtr<TextureBase> _observedAtlasTexture;
    void syncContentSize();
    void syncTransformSize();
    void applyFontAsset();
    void clearRenderedData();
    void rebuildBitmapTexture();
    void syncBitmapAtlas();
    void rebuildLetterTexture();
    double letterLayoutHeight(size_t lineCount) const;

    RenderEntity *_entity{nullptr};
    SpriteFrame *_renderFrame{nullptr};
    TextureBase *_renderTexture{nullptr};
    SpriteFrame::FrameChanged::EventID _renderFrameChanged;
    TextureBase::RenderDataChanged::EventID _renderTextureChanged;
    Color _renderColor{255, 255, 255, 255};
    bool _meshDirty{true};
    bool _hasGlyphQuads{false};
    std::vector<SpriteQuad> _glyphQuads;
    struct MeshChunk {
        std::vector<float> vertices;
        std::vector<uint16_t> indices;
    };
    std::vector<MeshChunk> _meshChunks;
    bool _syncingContentSize{false};
    UITransform *_transform{nullptr};
    UITransform::LayoutChanged::EventID _layoutChanged;
    UITransform::LayoutDestroyed::EventID _layoutDestroyed;

    std::string _string{"label"};
    std::string _font{"40px Arial"};
    std::string _fontFamily{"Arial"};
    bool _useSystemFont{true};
    bool _isBold{false};
    bool _isItalic{false};
    bool _isUnderline{false};
    float _fontSize{40.F};
    double _actualFontSize{0.0};
    float _underlineHeight{2.F};
    float _lineHeight{40.F};
    float _spacingX{0.0F};
    bool _wrap{true};
    int32_t _overflow{0};
    int32_t _cacheMode{0};
    int32_t _hAlign{1};
    int32_t _vAlign{1};
    bool _enableOutline{false};
    Color _outlineColor{0, 0, 0, 255};
    float _outlineWidth{2.F};
    bool _enableShadow{false};
    Color _shadowColor{0, 0, 0, 255};
    float _shadowBlur{2.F};
    float _shadowOffsetX{2.F};
    float _shadowOffsetY{2.F};
    float _layoutWidth{-1.F};
    float _layoutHeight{-1.F};
    float _lastContentWidth{0.0F};
    double _ttfContentWidth{0.0};
    float _lastContentHeight{0.0F};

    IntrusivePtr<FontAsset> _fontAsset;
    BitmapFontAsset *_bitmapFont{nullptr}; // owned by _fontAsset
    uint32_t _fontAssetRevision{0};
    LetterAtlas &acquireLetterAtlas();
    IntrusivePtr<LetterAtlas> _letterAtlas;

    IntrusivePtr<SpriteFrame> _bitmapAtlas;
    uint32_t _bitmapAtlasRevision{0};
    TextureBase *_bitmapTextureSeen{nullptr}; // comparison only; never dereferenced, owned through _bitmapAtlas
    uint32_t _bitmapWidthSeen{0};
    uint32_t _bitmapHeightSeen{0};
    int32_t _bitmapFormatSeen{-1};
    float _bitmapLineHeight{0.0F};

    IntrusivePtr<Texture2D> _texture;
    IntrusivePtr<Texture2D> _ttfTexture;
    IntrusivePtr<SpriteFrame> _ttfFrame;
    IntrusivePtr<SpriteFrame> _frame;
};

} // namespace cc
