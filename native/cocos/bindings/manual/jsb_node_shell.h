/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; }
namespace cc { class Node; }
namespace cc::bindings {
// Returns false for other classes or profiles without the native shell.
bool initializeNativeNodeShell(se::Object* object);
bool hasNativeNodeShell();
bool hasNativeNodeCleanup();
bool registerNativeNodeShell(se::Object* nodeClass, void (*listeners)(Node*));
bool synchronizeNativeChildren(Node* node);
void synchronizeNativeParent(Node* node);
void synchronizeNativeScene(Node* node);
bool notifyNativeInputOrder(Node* node);
void releaseNativeNodeShell(Node* node);
void destroyNativeNodeInput(Node* node);
void destructNativeNodeShell(Node* node);
void nativeChildAdded(Node* node, Node* child);
void nativeChildRemoved(Node* node, Node* child);
}
