/****************************************************************************
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.

 http =//www.cocos.com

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

#include "Debug.h"

namespace cc {
namespace debug {
const ccstd::string CONSOLE_LOG = "log";
const ccstd::string CONSOLE_WARN = "warn";
const ccstd::string CONSOLE_ERROR = "error";
const ccstd::string CONSOLE_ASSET = "assert";

const ccstd::string &getPrefixTag(DebugMode mode) {
    switch (mode) {
        case DebugMode::VERBOSE:
            return CONSOLE_LOG;
        case DebugMode::WARN:
            return CONSOLE_WARN;
        case DebugMode::ERROR_MODE:
            return CONSOLE_ERROR;
        default:
            return CONSOLE_ASSET;
    }
}

LogLevel getLogLevel(DebugMode mode) {
    switch (mode) {
        case DebugMode::VERBOSE:
            return LogLevel::LEVEL_DEBUG;
        case DebugMode::WARN:
            return LogLevel::WARN;
        case DebugMode::ERROR_MODE:
            return LogLevel::ERR;
        default:
            return LogLevel::FATAL;
    }
}

ccstd::string getTypedFormatter(DebugMode mode, uint32_t id) {
    const ccstd::string &tag = getPrefixTag(mode);
    ccstd::string msg;
#if CC_DEBUG > 0
    if (debugInfos.find(id) == debugInfos.end()) {
        msg = "unknown id";
    } else {
        msg = debugInfos[id];
    }
#else
    char szTmp[1024] = {0};
    snprintf(szTmp, sizeof(szTmp), "%s %d, please go to %s#%d to see details.", tag.c_str(), id, ERROR_MAP_URL.c_str(), id);
    msg = szTmp;
#endif

    return msg;
}

bool detail::LogMessage::append(const ccstd::string &value) {
    const auto pos = _message.find('%');
    if (pos != ccstd::string::npos && pos + 1 < _message.size() &&
        (_message[pos + 1] == 'd' || _message[pos + 1] == 's' || _message[pos + 1] == 'f')) {
        _message.replace(pos, 2, value);
    } else {
        _message += ' ';
        _message += value;
    }
    ++_parameterIndex;
    return true;
}

bool detail::LogMessage::append(const ccstd::any &value) {
    if (const auto *text = ccstd::any_cast<ccstd::string>(&value)) return append(*text);
    if (const auto *number = ccstd::any_cast<int>(&value)) return append(*number);
    if (const auto *number = ccstd::any_cast<unsigned int>(&value)) return append(*number);
    if (const auto *number = ccstd::any_cast<float>(&value)) return append(*number);
    if (const auto *text = ccstd::any_cast<const char *>(&value)) return append(*text);
    return invalidParameter();
}

bool detail::LogMessage::invalidParameter() const {
    CC_LOG_ERROR("DebugInfos: unsupported parameter in format \"%s\", parameter index: %d", _format.c_str(), _parameterIndex);
    return false;
}

void detail::LogMessage::write(DebugMode mode) const {
    cc::Log::logMessage(cc::LogType::KERNEL, getLogLevel(mode), "%s %s", getPrefixTag(mode).c_str(), _message.c_str());
}

void printLog(DebugMode mode, const ccstd::string &fmt, ccstd::any *arr, int paramsLength) {
    detail::LogMessage message(fmt);
    for (int i = 1; i <= paramsLength; ++i) {
        if (!message.append(arr[i])) return;
    }
    message.write(mode);
}

} // namespace debug
} // namespace cc
