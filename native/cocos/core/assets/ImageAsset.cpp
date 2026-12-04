/****************************************************************************
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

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

#include "core/assets/ImageAsset.h"

#include "platform/Image.h"

#include "base/Log.h"

namespace cc {

ImageAsset::~ImageAsset() = default;

void ImageAsset::clearPixels() {
    _pixels = nullptr;
    _arrayBuffer = nullptr;
    _scriptBuffer.setUndefined();
    _byteOffset = 0;
    _byteLength = 0;
    _mipmapLevelDataSize.clear();
}

void ImageAsset::destruct() {
    Super::destruct();
    clearPixels();
}

bool ImageAsset::setPixelBuffer(se::Object *buffer, size_t offset, size_t length) {
    uint8_t *data = nullptr;
    size_t size = 0;
    if (!buffer || !buffer->getArrayBufferData(&data, &size) || offset > size || length > size - offset) return false;
    // Hold the new backing before dropping a previous view of the same buffer.
    se::Value backing(buffer, true);
    clearPixels();
    _scriptBuffer = std::move(backing);
    _byteOffset = offset;
    _byteLength = length;
    return true;
}

void ImageAsset::setPixels(const IntrusivePtr<ImagePixelData> &pixels) {
    auto backing = pixels;
    clearPixels();
    _pixels = std::move(backing);
    _byteLength = _pixels ? _pixels->size() : 0;
}

void ImageAsset::setNativeAsset(const ccstd::any &obj) {
    if (obj.has_value()) {
        auto **pImage = const_cast<Image **>(ccstd::any_cast<Image *>(&obj));
        if (pImage != nullptr) {
            Image *image = *pImage;
            if (!image) return;
            uint8_t *data = nullptr;
            image->takeData(&data);
            setPixels(ccnew ImagePixelData(data, image->getDataLen()));

            _width = image->getWidth();
            _height = image->getHeight();
            _format = static_cast<PixelFormat>(image->getRenderFormat());
            _url = image->getFilePath();
            _mipmapLevelDataSize = image->getMipmapLevelDataSize();
        } else {
            const auto *imageSource = ccstd::any_cast<IMemoryImageSource>(&obj);
            if (imageSource != nullptr) {
                auto buffer = imageSource->data;
                if (!buffer) return;
                clearPixels();
                _arrayBuffer = std::move(buffer);
                _byteLength = _arrayBuffer->byteLength();
                _width = imageSource->width;
                _height = imageSource->height;
                _format = imageSource->format;
                _mipmapLevelDataSize = imageSource->mipmapLevelDataSize;
            } else {
                CC_LOG_WARNING("ImageAsset::setNativeAsset, unknown type!");
            }
        }
    }
}

size_t ImageAsset::getBackingSize() const {
    if (_pixels) return _pixels->size();
    if (_arrayBuffer) return _arrayBuffer->byteLength();
    uint8_t *data = nullptr;
    size_t size = 0;
    return _scriptBuffer.isObject() && _scriptBuffer.toObject()->getArrayBufferData(&data, &size) ? size : 0;
}

IntrusivePtr<ImageAsset> ImageAsset::createMipmap(size_t offset, size_t size, uint32_t width, uint32_t height) const {
    IntrusivePtr<ImageAsset> mipmap(ccnew ImageAsset());
    mipmap->_pixels = _pixels;
    mipmap->_arrayBuffer = _arrayBuffer;
    mipmap->_scriptBuffer = _scriptBuffer;
    mipmap->_byteOffset = offset;
    mipmap->_byteLength = size;
    mipmap->_width = width;
    mipmap->_height = height;
    mipmap->_format = _format;
    mipmap->_uuid = _uuid;
    return mipmap;
}

IntrusivePtr<ImageAsset> ImageAsset::extractMipmap0() {
    if (_mipmapLevelDataSize.empty()) return this;
    const auto size = _mipmapLevelDataSize.front();
    return size <= getBackingSize() ? createMipmap(0, size, _width, _height) : nullptr;
}

std::vector<IntrusivePtr<ImageAsset>> ImageAsset::extractMipmaps() {
    std::vector<IntrusivePtr<ImageAsset>> res{};

    if (!_mipmapLevelDataSize.empty()) {
        const auto backingSize = getBackingSize();
        size_t offset = 0UL;
        auto height = _height;
        auto width = _width;
        for (auto mipmapSize : _mipmapLevelDataSize) {
            if (mipmapSize > backingSize - offset) return {};
            res.emplace_back(createMipmap(offset, mipmapSize, width, height));
            offset += mipmapSize;
            width = std::max(width >> 1, 1U);
            height = std::max(height >> 1, 1U);
        }
    } else {
        res.emplace_back(this);
    }
    return res;
}

const uint8_t *ImageAsset::getData() const {
    if (_pixels) return _pixels->data() ? _pixels->data() + _byteOffset : nullptr;
    if (_arrayBuffer) {
        const auto size = _arrayBuffer->byteLength();
        const auto *data = _arrayBuffer->getData();
        return data && _byteOffset <= size && _byteLength <= size - _byteOffset ? data + _byteOffset : nullptr;
    }
    uint8_t *data = nullptr;
    size_t size = 0;
    if (!_scriptBuffer.isObject() || !_scriptBuffer.toObject()->getArrayBufferData(&data, &size) ||
        !data || _byteOffset > size || _byteLength > size - _byteOffset) return nullptr;
    return data + _byteOffset;
}

se::Object *ImageAsset::createMipDataView() const {
    if (!getData()) return nullptr;
    auto *buffer = _arrayBuffer ? _arrayBuffer->getJSArrayBuffer() : (_scriptBuffer.isObject() ? _scriptBuffer.toObject() : nullptr);
    if (buffer) {
        return se::Object::createTypedArrayWithBuffer(se::Object::TypedArrayType::UINT8, buffer, _byteOffset, _byteLength);
    }
    return se::Object::createTypedArray(se::Object::TypedArrayType::UINT8, getData(), _byteLength);
}

uint32_t ImageAsset::getWidth() const {
    return _width;
}

uint32_t ImageAsset::getHeight() const {
    return _height;
}

PixelFormat ImageAsset::getFormat() const {
    return _format;
}

const std::vector<uint32_t> &ImageAsset::getMipmapLevelDataSize() const {
    return _mipmapLevelDataSize;
}

bool ImageAsset::isCompressed() const {
    return (_format >= PixelFormat::RGB_ETC1 && _format <= PixelFormat::RGBA_ASTC_12X12) || (_format >= PixelFormat::RGB_A_PVRTC_2BPPV1 && _format <= PixelFormat::RGBA_ETC1);
}

const ccstd::string &ImageAsset::getUrl() const {
    return _url;
}

} // namespace cc
