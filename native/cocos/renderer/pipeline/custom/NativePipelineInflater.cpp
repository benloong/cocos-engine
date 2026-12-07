/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "renderer/pipeline/custom/NativePipelineInflater.h"
#include <zlib.h>
#include <algorithm>
#include <array>
#include <limits>

namespace {
struct HuffmanTable {
    std::vector<uint32_t> values;
    unsigned minimum{0};
    unsigned maximum{0};

    bool build(const std::vector<uint8_t> &lengths) {
        maximum = 0;
        minimum = 16;
        for (const auto bits : lengths) {
            if (bits > 15) return false;
            maximum = std::max(maximum, static_cast<unsigned>(bits));
            if (bits) minimum = std::min(minimum, static_cast<unsigned>(bits));
        }
        if (!maximum) {
            minimum = 0;
            values.assign(1, 0);
            return true;
        }
        values.assign(1U << maximum, 0);
        uint32_t code = 0;
        for (unsigned bits = 1; bits <= maximum; ++bits) {
            for (size_t symbol = 0; symbol < lengths.size(); ++symbol) {
                if (lengths[symbol] != bits) continue;
                if (code >= (1U << bits)) return false;
                uint32_t reversed = 0, value = code++;
                for (unsigned i = 0; i < bits; ++i) {
                    reversed = (reversed << 1U) | (value & 1U);
                    value >>= 1U;
                }
                for (size_t index = reversed; index < values.size(); index += 1U << bits) values[index] = (bits << 16U) | static_cast<uint32_t>(symbol);
            }
            code <<= 1U;
        }
        return true;
    }
};

// Follow the old decoder's bit look-ahead and growth points. Native zlib owns
// decoding/validation; this walk reproduces the observable ArrayBuffer capacity.
struct LegacyCapacity {
    const uint8_t *data;
    size_t size;
    size_t position{2};
    uint32_t buffer{0};
    unsigned bits{0};
    size_t output{0};
    size_t capacity{32768};
    size_t decodedLength;

    bool read(unsigned count, unsigned &value) {
        if (count > bits && position + ((count - bits + 7U) >> 3U) >= size) return false;
        while (bits < count) {
            if (position >= size) return false;
            buffer |= static_cast<uint32_t>(data[position++]) << bits;
            bits += 8;
        }
        value = buffer & ((1U << count) - 1U);
        buffer >>= count;
        bits -= count;
        return true;
    }
    bool symbol(const HuffmanTable &table, unsigned &value) {
        while (bits < table.maximum && position < size) {
            buffer |= static_cast<uint32_t>(data[position++]) << bits;
            bits += 8;
        }
        const auto entry = table.values[buffer & ((1U << table.maximum) - 1U)];
        const auto count = entry >> 16U;
        if (!count || count > bits) return false;
        value = entry & 65535U;
        buffer >>= count;
        bits -= count;
        return true;
    }
    bool grow(unsigned minimum, bool stored = false) {
        size_t next = 0;
        const auto factor = stored ? 2U : size / position + 1U;
        if (factor < 2) {
            if (!minimum) return false;
            const double estimate = 129.0 * static_cast<double>(size - position) / minimum;
            if (estimate >= std::numeric_limits<int32_t>::max()) return false;
            const auto extra = static_cast<size_t>(estimate);
            next = extra < capacity ? capacity + extra : capacity * 2;
        } else {
            if (capacity > static_cast<size_t>(std::numeric_limits<int32_t>::max()) / factor) return false;
            next = capacity * factor;
        }
        if (next <= capacity || next > static_cast<size_t>(std::numeric_limits<int32_t>::max())) return false;
        capacity = next;
        return true;
    }
    bool scan() {
        constexpr std::array<unsigned, 19> order{16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15};
        constexpr std::array<unsigned, 29> lengthBase{3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258};
        constexpr std::array<unsigned, 29> lengthBits{0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0};
        constexpr std::array<unsigned, 30> distanceBits{0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13};
        bool final = false;
        do {
            unsigned header;
            if (!read(3, header)) return false;
            final = (header & 1U) != 0;
            const auto type = header >> 1U;
            if (!type) {
                buffer = bits = 0;
                if (position + 4 > size) return false;
                const size_t count = data[position] | (static_cast<unsigned>(data[position + 1]) << 8U);
                position += 4;
                if (count > size - position || count > decodedLength - std::min(output, decodedLength)) return false;
                while (output + count > capacity)
                    if (!grow(1, true)) return false;
                output += count;
                position += count;
                continue;
            }
            HuffmanTable literal, distance;
            if (type == 1) {
                std::vector<uint8_t> lengths(288, 8);
                std::fill(lengths.begin() + 144, lengths.begin() + 256, 9);
                std::fill(lengths.begin() + 256, lengths.begin() + 280, 7);
                if (!literal.build(lengths) || !distance.build(std::vector<uint8_t>(32, 5))) return false;
            } else if (type == 2) {
                unsigned literals, distances, codes, value;
                if (!read(5, literals) || !read(5, distances) || !read(4, codes)) return false;
                literals += 257;
                distances += 1;
                codes += 4;
                std::vector<uint8_t> lengths(19, 0);
                for (unsigned i = 0; i < codes; ++i) {
                    if (!read(3, value)) return false;
                    lengths[order[i]] = static_cast<uint8_t>(value);
                }
                HuffmanTable codeTable;
                if (!codeTable.build(lengths)) return false;
                lengths.clear();
                const auto total = literals + distances;
                while (lengths.size() < total) {
                    if (!symbol(codeTable, value)) return false;
                    if (value < 16) {
                        lengths.push_back(static_cast<uint8_t>(value));
                    } else {
                        unsigned extra, count, repeated = 0;
                        if (value == 16) {
                            if (lengths.empty() || !read(2, extra)) return false;
                            count = extra + 3;
                            repeated = lengths.back();
                        } else if (value == 17) {
                            if (!read(3, extra)) return false;
                            count = extra + 3;
                        } else if (value == 18) {
                            if (!read(7, extra)) return false;
                            count = extra + 11;
                        } else {
                            return false;
                        }
                        if (count > total - lengths.size()) return false;
                        lengths.insert(lengths.end(), count, static_cast<uint8_t>(repeated));
                    }
                }
                if (!literal.build(std::vector<uint8_t>(lengths.begin(), lengths.begin() + literals)) || !distance.build(std::vector<uint8_t>(lengths.begin() + literals, lengths.end()))) return false;
            } else {
                return false;
            }
            for (;;) {
                unsigned value;
                if (!symbol(literal, value)) return false;
                if (value == 256) break;
                size_t count = 1;
                if (value > 256) {
                    const auto index = value - 257;
                    if (index >= lengthBase.size()) return false;
                    unsigned extra = 0, distanceCode;
                    if (lengthBits[index] && !read(lengthBits[index], extra)) return false;
                    count = lengthBase[index] + extra;
                    if (!symbol(distance, distanceCode) || distanceCode >= distanceBits.size()) return false;
                    if (distanceBits[distanceCode] && !read(distanceBits[distanceCode], extra)) return false;
                }
                if (count > decodedLength - std::min(output, decodedLength)) return false;
                if (output + count > capacity && !grow(literal.minimum)) return false;
                output += count;
                if (output > capacity) return false;
            }
            while (bits >= 8) {
                bits -= 8;
                --position;
            }
        } while (!final);
        return output == decodedLength;
    }
};
} // namespace

bool inflate_native_pipeline_layout(const uint8_t *data, size_t size, std::vector<uint8_t> &result, size_t &length) {
    result.clear();
    length = 0;
    if (size < 2 || size > std::numeric_limits<uInt>::max() || (data[0] & 15U) != 8 || ((static_cast<unsigned>(data[0]) << 8U) + data[1]) % 31U || (data[1] & 32U)) return false;
    z_stream stream{};
    if (inflateInit2(&stream, -MAX_WBITS) != Z_OK) return false;
    struct EndInflate {
        z_stream *stream;
        ~EndInflate() { inflateEnd(stream); }
    } end{&stream};
    stream.next_in = const_cast<Bytef *>(data + 2);
    stream.avail_in = static_cast<uInt>(size - 2);
    std::array<uint8_t, 32768> chunk{};
    int status;
    do {
        stream.next_out = chunk.data();
        stream.avail_out = static_cast<uInt>(chunk.size());
        status = inflate(&stream, Z_NO_FLUSH);
        if (status != Z_OK && status != Z_STREAM_END) return false;
        const auto count = chunk.size() - stream.avail_out;
        if (!count && status != Z_STREAM_END) return false;
        result.insert(result.end(), chunk.begin(), chunk.begin() + count);
    } while (status != Z_STREAM_END);
    length = result.size();
    LegacyCapacity capacity{data, size, 2, 0, 0, 0, 32768, length};
    if (!capacity.scan()) return false;
    result.resize(capacity.capacity, 0);
    return true;
}
