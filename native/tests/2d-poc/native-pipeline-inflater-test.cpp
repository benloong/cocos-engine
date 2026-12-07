/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <fcntl.h>
#include <io.h>
#include <cstdio>
#include "renderer/pipeline/custom/NativePipelineInflater.h"
int main() {
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
    uint32_t count;
    while (fread(&count, sizeof(count), 1, stdin) == 1) {
        std::vector<uint8_t> source(count), result;
        if (fread(source.data(), 1, count, stdin) != count) return 1;
        size_t length;
        const bool ok = inflate_native_pipeline_layout(source.data(), source.size(), result, length);
        uint32_t header[]{ok ? 1U : 0U, static_cast<uint32_t>(length), ok ? static_cast<uint32_t>(result.size()) : 0U};
        fwrite(header, sizeof(header), 1, stdout);
        if (ok) fwrite(result.data(), 1, result.size(), stdout);
    }
}
