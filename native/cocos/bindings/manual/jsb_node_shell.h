/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se {
class Object;
class Value;
}
namespace cc {
class Node;
}
namespace cc::bindings {
// Returns false for other classes or profiles without the native shell.
bool initializeNativeNodeShell(se::Object* object);
bool resolveNativeNodeShellScene(se::Object* owner, const se::Value& method, se::Value& result, bool& handled);
bool hasNativeNodeShell();
bool hasNativeNodeCleanup();
bool registerNativeNodeShell(se::Object* nodeClass, void (*listeners)(Node*));
bool synchronizeNativeChildren(Node* node);
bool getPendingNativeNodeChildrenView(Node* node, se::Value& value);
bool finishNativeNodeChildrenView(Node* node, const se::Value& value);
bool getNativeNodeProcessor(Node* node, se::Value& value);
void synchronizeNativeParent(Node* node);
void synchronizeNativeScene(Node* node);
bool notifyNativeInputOrder(Node* node);
void releaseNativeNodeShell(Node* node);
bool destroyNativeNodeInput(Node* node);
bool destructNativeNodeShell(Node* node);
} // namespace cc::bindings
