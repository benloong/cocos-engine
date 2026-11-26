// Opt-in Windows diagnostic player instrumentation. Never enabled in shipping builds.
#pragma once

#include <cstdio>
#include <cstring>
#include <v8-inspector.h>
#include "rapidjson/document.h"
#include "rapidjson/stringbuffer.h"
#include "rapidjson/writer.h"

namespace se::frameTrace {
// Inspector requires ownership-bearing protocol parameters. Runtime/session ownership
// stays explicit; this observer creates no transport and never enables the debugger.
class FrameCoverage final : public v8_inspector::V8InspectorClient, public v8_inspector::V8Inspector::Channel {
public:
    explicit FrameCoverage(v8::Isolate *isolate) : _isolate(isolate) {
        v8::HandleScope scope(isolate);
        _inspector = v8_inspector::V8Inspector::create(isolate, this).release();
        const auto context = isolate->GetCurrentContext();
        const uint8_t name[] = "native-frame-coverage";
        _inspector->contextCreated(v8_inspector::V8ContextInfo(context, 1, {name, sizeof(name) - 1}));
        _session = _inspector->connect(1, this, {}, v8_inspector::V8Inspector::kFullyTrusted).release();
        command(R"({"id":1,"method":"Profiler.enable"})");
        command(R"({"id":2,"method":"Profiler.startPreciseCoverage","params":{"callCount":true,"detailed":true,"allowTriggeredUpdates":false}})");
    }

    ~FrameCoverage() override {
        v8::HandleScope scope(_isolate);
        command(R"({"id":3,"method":"Profiler.stopPreciseCoverage"})");
        command(R"({"id":4,"method":"Profiler.disable"})");
        delete _session;
        _inspector->contextDestroyed(_isolate->GetCurrentContext());
        delete _inspector;
    }

    void sample(const char *kind, unsigned frame) {
        _kind = kind;
        _frame = frame;
        command(R"({"id":5,"method":"Profiler.takePreciseCoverage"})");
    }

    void sendResponse(int id, std::unique_ptr<v8_inspector::StringBuffer> message) override {
        const auto view = message->string();
        v8::HandleScope scope(_isolate);
        // Encoding a protocol string does not evaluate script or coerce user values.
        auto value = view.is8Bit()
            ? v8::String::NewFromOneByte(_isolate, view.characters8(), v8::NewStringType::kNormal, static_cast<int>(view.length()))
            : v8::String::NewFromTwoByte(_isolate, view.characters16(), v8::NewStringType::kNormal, static_cast<int>(view.length()));
        v8::String::Utf8Value encoded(_isolate, value.ToLocalChecked());
        rapidjson::Document response;
        response.Parse(*encoded, encoded.length());
        if (response.HasParseError() || !response.IsObject() || response.HasMember("error")) {
            std::printf("FRAME_COVERAGE_ERROR %d %s\n", id, *encoded);
            return;
        }
        if (id != 5) return;
        rapidjson::StringBuffer buffer;
        rapidjson::Writer<rapidjson::StringBuffer> writer(buffer);
        writer.StartObject();
        writer.Key("kind"); writer.String(_kind);
        writer.Key("frame"); writer.Uint(_frame);
        writer.Key("scripts"); writer.StartArray();
        for (const auto &script : response["result"]["result"].GetArray()) {
            bool opened = false;
            for (const auto &function : script["functions"].GetArray()) {
                bool executed = false;
                for (const auto &range : function["ranges"].GetArray()) {
                    if (range["count"].GetUint64() != 0) executed = true;
                }
                if (!executed) continue;
                if (!opened) {
                    writer.StartObject();
                    writer.Key("scriptId"); script["scriptId"].Accept(writer);
                    writer.Key("url"); script["url"].Accept(writer);
                    writer.Key("functions"); writer.StartArray();
                    opened = true;
                }
                function.Accept(writer);
            }
            if (opened) { writer.EndArray(); writer.EndObject(); }
        }
        writer.EndArray(); writer.EndObject();
        std::printf("FRAME_COVERAGE %s\n", buffer.GetString());
    }

    void sendNotification(std::unique_ptr<v8_inspector::StringBuffer>) override {}
    void flushProtocolNotifications() override {}

private:
    void command(const char *json) {
        v8::HandleScope scope(_isolate);
        if (_session) _session->dispatchProtocolMessage({reinterpret_cast<const uint8_t *>(json), std::strlen(json)});
        else std::printf("FRAME_COVERAGE_ERROR missing session\n");
    }

    v8::Isolate *_isolate;
    v8_inspector::V8Inspector *_inspector{nullptr};
    v8_inspector::V8InspectorSession *_session{nullptr};
    const char *_kind{"startup"};
    unsigned _frame{0};
};
} // namespace se::frameTrace
