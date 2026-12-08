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

#include <cstdlib>
#include <cstring>
#include <limits>
#include "platform/Image.h"

#include "base/Log.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/data/JSBNativeDataHolder.h"

namespace cc {
namespace {
constexpr uint32_t PACKED_MIP_MAGIC = 0x50494d43;
constexpr size_t PACKED_HEADER_SIZE = 8;

struct ImageBytes {
    uint8_t *data{nullptr};
    size_t size{0};

    bool read(const se::Value &value) {
        if (!value.isObject()) return false;
        auto *object = value.toObject();
        if (object->isTypedArray()) return object->getTypedArrayData(&data, &size);
        return object->isArrayBuffer() && object->getArrayBufferData(&data, &size);
    }
};

uint32_t readLE32(const uint8_t *bytes) {
    return bytes[0] | (uint32_t(bytes[1]) << 8U) | (uint32_t(bytes[2]) << 16U) | (uint32_t(bytes[3]) << 24U);
}

bool hasCompressedHeader(const uint8_t *bytes, size_t size, uint32_t type) {
    switch (type) {
        case 0:
            if (size < 52) return false;
            if (readLE32(bytes) == 0x03525650) return readLE32(bytes + 48) <= size - 52;
            return readLE32(bytes) == 52 && readLE32(bytes + 44) == 0x21525650;
        case 1:
            return size >= 16 && (std::memcmp(bytes, "PKM 10", 6) == 0 || std::memcmp(bytes, "PKM 20", 6) == 0);
        case 2:
            return size >= 16 && readLE32(bytes) == 0x5ca1ab13;
        default:
            return false;
    }
}

bool appendCompressedMip(const uint8_t *bytes, size_t size, uint32_t type, Image &image, ccstd::vector<uint8_t> &pixels) {
    constexpr auto MAX_SIZE = std::numeric_limits<uint32_t>::max();
    if (!bytes || size > MAX_SIZE || pixels.size() > MAX_SIZE ||
        !hasCompressedHeader(bytes, size, type) ||
        !image.initWithImageData(bytes, static_cast<uint32_t>(size)) || !image.getData() ||
        image.getWidth() <= 0 || image.getHeight() <= 0 ||
        image.getDataLen() > MAX_SIZE - pixels.size()) return false;
    pixels.insert(pixels.end(), image.getData(), image.getData() + image.getDataLen());
    return true;
}

se::Value createPixelArray(const ccstd::vector<uint8_t> &pixels) {
    se::HandleObject view(se::Object::createTypedArray(se::Object::TypedArrayType::UINT8, pixels.data(), pixels.size()));
    return view ? se::Value(view, true) : se::Value::Null;
}
} // namespace

ImageAsset::~ImageAsset() = default;

se::Value ImageAsset::parseCompressedTextures(const se::Value &file, uint32_t type) {
    ImageBytes bytes;
    if (!bytes.read(file) || !bytes.data || bytes.size < sizeof(uint32_t)) return se::Value::Null;
    const bool packed = readLE32(bytes.data) == PACKED_MIP_MAGIC;
    if (packed && bytes.size < PACKED_HEADER_SIZE) return se::Value::Null;
    const uint32_t count = packed ? readLE32(bytes.data + 4) : 1;
    if (packed && (!count || count > (bytes.size - PACKED_HEADER_SIZE) / sizeof(uint32_t))) return se::Value::Null;
    size_t offset = packed ? PACKED_HEADER_SIZE + size_t(count) * sizeof(uint32_t) : 0;
    ccstd::vector<uint8_t> pixels;
    se::HandleObject mipSizes(se::Object::createArrayObject(packed ? count : 0));
    if (!mipSizes) return se::Value::Null;
    uint32_t width = 0;
    uint32_t height = 0;
    PixelFormat format = PixelFormat::RGBA8888;
    for (uint32_t level = 0; level < count; ++level) {
        const size_t length = packed ? readLE32(bytes.data + PACKED_HEADER_SIZE + size_t(level) * sizeof(uint32_t)) : bytes.size;
        Image image;
        if (length > bytes.size - offset || !appendCompressedMip(bytes.data + offset, length, type, image, pixels)) return se::Value::Null;
        if (!level) {
            width = static_cast<uint32_t>(image.getWidth());
            height = static_cast<uint32_t>(image.getHeight());
            format = static_cast<PixelFormat>(image.getRenderFormat());
        }
        if (packed && !mipSizes->setArrayElement(level, se::Value(image.getDataLen()))) return se::Value::Null;
        offset += length;
    }
    se::HandleObject result(se::Object::createPlainObject());
    auto data = createPixelArray(pixels);
    if (!result || !data.isObject() || !result->setProperty("_data", data) ||
        !result->setProperty("_compressed", se::Value(true)) || !result->setProperty("width", se::Value(width)) ||
        !result->setProperty("height", se::Value(height)) || !result->setProperty("format", se::Value(static_cast<uint32_t>(format))) ||
        !result->setProperty("mipmapLevelDataSize", se::Value(mipSizes))) return se::Value::Null;
    return se::Value(result, true);
}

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

bool ImageAsset::setData(const se::Value &input) {
    if (!input.isObject()) return false;
    auto *source = input.toObject();
    uint8_t *data = nullptr;
    size_t size = 0;
    if (source->isArrayBuffer()) {
        return source->getArrayBufferData(&data, &size) && setPixelBuffer(source, 0, size);
    }
    if (!source->isTypedArray()) {
        const auto *type = source->_getClass();
        if (!type || std::strcmp(type->getName(), "JSBNativeDataHolder") != 0) return false;
        const auto *holder = source->getTypedPrivateData<JSBNativeDataHolder>();
        if (!holder) return false;
        setPixels(holder->getPixels());
        return true;
    }
    if (!source->getTypedArrayData(&data, &size)) return false;

    se::Value buffer;
    uint8_t *base = nullptr;
    if (!source->getProperty("buffer", &buffer) || !buffer.isObject() ||
        !buffer.toObject()->isArrayBuffer() || !buffer.toObject()->getArrayBufferData(&base, nullptr)) return false;
    const auto begin = reinterpret_cast<uintptr_t>(base);
    const auto address = reinterpret_cast<uintptr_t>(data);
    return address >= begin && setPixelBuffer(buffer.toObject(), address - begin, size);
}

void ImageAsset::reset(const IMemoryImageSource &source) {
    auto buffer = source.data;
    if (!buffer) return;
    clearPixels();
    _arrayBuffer = std::move(buffer);
    _byteLength = _arrayBuffer->byteLength();
    _width = source.width;
    _height = source.height;
    if (!_isFormatFixed) _format = source.format;
    _mipmapLevelDataSize = source.mipmapLevelDataSize;
}

bool ImageAsset::reset(const se::Value &source, uint32_t width, uint32_t height, PixelFormat format,
                       const ccstd::string &url, const ccstd::vector<uint32_t> &mipmapLevelDataSize, bool fixedFormat) {
    auto mipSizes = mipmapLevelDataSize;
    if (!setData(source)) return false;
    _width = width;
    _height = height;
    if (fixedFormat) setFixedFormat(format);
    else if (!_isFormatFixed) _format = format;
    _url = url;
    _mipmapLevelDataSize = std::move(mipSizes);
    return true;
}

void ImageAsset::initDefault(const ccstd::optional<ccstd::string> &uuid) {
    Super::initDefault(uuid);
    static constexpr uint8_t PIXELS[]{255, 0, 255, 255, 255, 0, 255, 255,
                                      255, 0, 255, 255, 255, 0, 255, 255};
    auto *data = static_cast<uint8_t *>(std::malloc(sizeof(PIXELS)));
    if (!data) return;
    std::memcpy(data, PIXELS, sizeof(PIXELS));
    setPixels(ccnew ImagePixelData(data, sizeof(PIXELS)));
    _width = 2;
    _height = 2;
    _format = PixelFormat::RGBA8888;
    _isFormatFixed = false;
    _url.clear();
}

bool ImageAsset::validate() const {
    return getData() != nullptr;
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
            if (!_isFormatFixed) _format = static_cast<PixelFormat>(image->getRenderFormat());
            _url = image->getFilePath();
            _mipmapLevelDataSize = image->getMipmapLevelDataSize();
        } else {
            const auto *imageSource = ccstd::any_cast<IMemoryImageSource>(&obj);
            if (imageSource != nullptr) {
                reset(*imageSource);
            } else {
                CC_LOG_WARNING("ImageAsset::setNativeAsset, unknown type!");
            }
        }
    }
}

IntrusivePtr<ImageAsset> ImageAsset::createMipmap(size_t offset, size_t size, uint32_t width, uint32_t height) const {
    IntrusivePtr<ImageAsset> mipmap(ccnew ImageAsset());
    mipmap->_pixels = _pixels;
    mipmap->_arrayBuffer = _arrayBuffer;
    mipmap->_scriptBuffer = _scriptBuffer;
    mipmap->_byteOffset = _byteOffset + offset;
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
    return getData() && size <= _byteLength ? createMipmap(0, size, _width, _height) : nullptr;
}

std::vector<IntrusivePtr<ImageAsset>> ImageAsset::extractMipmaps() {
    std::vector<IntrusivePtr<ImageAsset>> res{};

    if (!_mipmapLevelDataSize.empty()) {
        if (!getData()) return {};
        size_t offset = 0UL;
        auto height = _height;
        auto width = _width;
        for (auto mipmapSize : _mipmapLevelDataSize) {
            if (mipmapSize > _byteLength - offset) return {};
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

se::Value ImageAsset::getPixelData() const {
    const auto *pixels = getData();
    if (!pixels) return se::Value::Null;
    auto *buffer = _arrayBuffer ? _arrayBuffer->getJSArrayBuffer() : (_scriptBuffer.isObject() ? _scriptBuffer.toObject() : nullptr);
    se::HandleObject view(buffer ? se::Object::createTypedArrayWithBuffer(se::Object::TypedArrayType::UINT8, buffer, _byteOffset, _byteLength)
                                 : se::Object::createTypedArray(se::Object::TypedArrayType::UINT8, pixels, _byteLength));
    return view ? se::Value(view, true) : se::Value::Null;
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
