/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/input/PointerEventDispatcher.h"
#include <algorithm>
#include <cmath>
#include "2d/framework/UITransform.h"
#include "2d/renderer/Batcher2d.h"
#include "core/Root.h"
#include "core/input/NodePointerProcessor.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "scene/Camera.h"

namespace cc {
namespace {
template <class Function>
bool retainedCall(PointerEventDispatcher::Processor* processor, Function function) {
    IntrusivePtr<PointerEventDispatcher::Processor> owner(processor);
    return function();
}
} // namespace

PointerEventDispatcher &PointerEventDispatcher::getInstance() {
    static PointerEventDispatcher dispatcher;
    return dispatcher;
}

PointerEventDispatcher::Processor::Processor(Node* node) : Processor(node, false) {}
PointerEventDispatcher::Processor::Processor(Node* node, bool routesNodeEvents)
: _node(node), _retained(node && node->getRefCount() != 0), _routesNodeEvents(routesNodeEvents) {
    if (_retained) _node->addRef();
}
PointerEventDispatcher::Processor::~Processor() {
    if (_retained) _node->release();
}
bool PointerEventDispatcher::Processor::enabled() const {
    const auto* value = _node->getRuntimeEventProcessor(false);
    return value && value->isEnabled();
}
bool PointerEventDispatcher::Processor::refreshPriority() {
    auto* root = Root::getInstance();
    auto* batcher = root ? root->getBatcher2D() : nullptr;
    auto* camera = batcher ? batcher->getFirstRenderCamera(_node) : nullptr;
    cachedCameraPriority = camera ? camera->getPriority() : 0;
    return true;
}
bool PointerEventDispatcher::Processor::claims(Claim operation, double id, size_t& index, bool& value) {
    value = false;
    switch (operation) {
        case Claim::EMPTY: value = _claimed.empty(); break;
        case Claim::FIND: {
            const auto found = std::find(_claimed.begin(), _claimed.end(), id);
            value = found != _claimed.end();
            if (value) index = found - _claimed.begin();
            break;
        }
        case Claim::ADD: _claimed.push_back(id); break;
        case Claim::REMOVE:
            if (index < _claimed.size()) _claimed.erase(_claimed.begin() + index);
            break;
        case Claim::CLEAR: _claimed.clear(); break;
    }
    return true;
}
PointerEventDispatcher::~PointerEventDispatcher() { clear(); }
bool PointerEventDispatcher::contains(const std::vector<Processor*>& list, Processor* value) {
    return std::find(list.begin(), list.end(), value) != list.end();
}
void PointerEventDispatcher::append(std::vector<Processor*>& list, Processor* value) {
    if (!contains(list, value)) {
        list.push_back(value);
        value->addRef();
    }
}
void PointerEventDispatcher::erase(std::vector<Processor*>& list, Processor* value) {
    const auto found = std::find(list.begin(), list.end(), value);
    if (found != list.end()) {
        list.erase(found);
        value->release();
    }
}
void PointerEventDispatcher::add(Processor* value) {
    auto* input = value->node()->getRuntimeEventProcessor();
    // A node participates in one input service. Individual native handlers on
    // that node can still have separate registrations in the same service.
    CC_ASSERT(!input->getPointerDispatcher() || input->getPointerDispatcher() == this);
    if (input->getPointerDispatcher() && input->getPointerDispatcher() != this) return;
    input->setPointerDispatcher(this);
    // Removing from a pending vector can release its last registration.
    IntrusivePtr<Processor> owner(value);
    if (_depth == 0) {
        if (!contains(_processors, value)) {
            append(_processors, value);
            _dirty = true;
        }
    } else
        append(_add, value);
    erase(_remove, value);
    syncNativeNode(value->node());
}
void PointerEventDispatcher::remove(Processor* value) {
    IntrusivePtr<Processor> owner(value);
    if (_depth == 0) {
        erase(_processors, value);
        _dirty = true;
    } else
        append(_remove, value);
    erase(_add, value);
    syncNativeNode(value->node());
    detachIfUnused(value->node());
}
bool PointerEventDispatcher::hasNativeNode(Node* node) const {
    return _nativeNodes.find(node) != _nativeNodes.end();
}
void PointerEventDispatcher::retainNativeNode(Node* node) {
    if (!node) return;
    const auto* service = node->getRuntimeEventProcessor()->getPointerDispatcher();
    CC_ASSERT(!service || service == this);
    if (service && service != this) return;
    auto found = _nativeNodes.find(node);
    if (found == _nativeNodes.end()) {
        found = _nativeNodes.emplace(node, NativeNode{0, new NodePointerProcessor(node, *this)}).first;
    }
    ++found->second.registrations;
    syncNativeNode(node);
}
void PointerEventDispatcher::releaseNativeNode(Node* node) {
    const auto found = _nativeNodes.find(node);
    if (found == _nativeNodes.end() || --found->second.registrations != 0) return;
    auto processor = std::move(found->second.processor);
    _nativeNodes.erase(found);
    remove(processor);
}
void PointerEventDispatcher::syncNativeNode(Node* node) {
    if (_syncingNative) return;
    const auto found = _nativeNodes.find(node);
    if (found == _nativeNodes.end()) return;
    auto* native = found->second.processor.get();
    bool other = false;
    for (const auto* list : {&_processors, &_add})
        for (auto* processor : *list) {
            if (processor->node() == node && processor != native && processor->_routesNodeEvents && !contains(_remove, processor)) other = true;
        }
    const bool registered = contains(_add, native) || (contains(_processors, native) && !contains(_remove, native));
    if (registered == !other) return;
    _syncingNative = true;
    struct ResetSync {
        bool& syncing;
        ~ResetSync() { syncing = false; }
    } reset{_syncingNative};
    if (other)
        remove(native);
    else
        add(native);
}
void PointerEventDispatcher::detachIfUnused(Node* node) {
    if (_hovered == node) return;
    for (const auto* list : {&_processors, &_add, &_remove})
        for (auto* entry : *list)
            if (entry->node() == node) return;
    auto* input = node->getRuntimeEventProcessor(false);
    if (input && input->getPointerDispatcher() == this) input->setPointerDispatcher(nullptr);
}
void PointerEventDispatcher::removeNode(Node* node) {
    if (_hovered == node) setHovered(nullptr);
    IntrusivePtr<Processor> native;
    const auto found = _nativeNodes.find(node);
    if (found != _nativeNodes.end()) {
        native = std::move(found->second.processor);
        _nativeNodes.erase(found);
    }
    std::vector<IntrusivePtr<Processor>> entries;
    for (const auto* list : {&_processors, &_add, &_remove})
        for (auto* value : *list) {
            if (value->node() == node && std::find(entries.begin(), entries.end(), value) == entries.end()) {
                entries.emplace_back(value);
            }
        }
    for (auto& value : entries) {
        remove(value);
        value.reset();
    }
}
void PointerEventDispatcher::setHovered(Node* node) {
    if (_hovered == node) return;
    auto* previous = _hovered;
    const bool retained = _hoverRetained;
    _hovered = node;
    _hoverRetained = node && node->getRefCount() != 0;
    if (_hoverRetained) node->addRef();
    if (node) {
        auto* input = node->getRuntimeEventProcessor();
        CC_ASSERT(!input->getPointerDispatcher() || input->getPointerDispatcher() == this);
        input->setPointerDispatcher(this);
    }
    if (_hoverObserver && !RuntimeEventTarget::isNativeDispatch()) _hoverObserver(node);
    if (previous) detachIfUnused(previous);
    if (retained) previous->release();
}
bool PointerEventDispatcher::dirty() const { return _dirty || _revision != NodeEventProcessor::getInputOrderRevision(); }
const std::vector<PointerEventDispatcher::Processor*>& PointerEventDispatcher::list(unsigned which) const {
    return which == 1 ? _add : which == 2 ? _remove
                                          : _processors;
}
int PointerEventDispatcher::compare(Processor* left, Processor* right) {
    const auto valid = [](Node* node) {
        return node && !(node->_objFlags & (CCObject::Flags::DESTROYING | CCObject::Flags::DESTROYED)) && node->isActiveInHierarchy() &&
               Component::cast<UITransform>(node->getUIComponent(UITransform::TYPE_ID));
    };
    auto* a = left->node();
    auto* b = right->node();
    const bool av = valid(a), bv = valid(b);
    if (!av || !bv) {
        if (av != bv) return av ? -1 : 1;
        // V8's legacy comparator returns -1 for every invalid right operand.
        // Its resulting invalid group reverses the current input order. Use an
        // explicit rank so the native comparator remains a strict ordering.
        return left->cachedSortOrder == right->cachedSortOrder ? 0 : left->cachedSortOrder > right->cachedSortOrder ? -1
                                                                                                                    : 1;
    }
    const double lp = std::isnan(left->cachedCameraPriority) ? 0 : left->cachedCameraPriority;
    const double rp = std::isnan(right->cachedCameraPriority) ? 0 : right->cachedCameraPriority;
    if (lp != rp) return lp > rp ? -1 : 1;
    // Different detached trees have no shared sibling order. Keep registration
    // order instead of following the legacy comparator's unbounded root swap.
    if (left->cachedTreeOrder != right->cachedTreeOrder) return left->cachedTreeOrder < right->cachedTreeOrder ? -1 : 1;
    auto* first = a;
    auto* second = b;
    bool exchange = false;
    const auto sameParent = [](Node* a, Node* b) {
        auto* p = a ? a->getParent() : nullptr;
        auto* q = b ? b->getParent() : nullptr;
        return p == q || (p && q && p->getUuid() == q->getUuid());
    };
    while (!sameParent(first, second)) {
        auto* p = first ? first->getParent() : nullptr;
        first = p && !p->getParent() ? (exchange = true, b) : p;
        auto* q = second ? second->getParent() : nullptr;
        second = q && !q->getParent() ? (exchange = true, a) : q;
    }
    if (first && second && first->getUuid() == second->getUuid()) {
        if (first->getUuid() == b->getUuid()) return -1;
        if (first->getUuid() == a->getUuid()) return 1;
    }
    const auto one = first ? first->getSiblingIndex() : 0, two = second ? second->getSiblingIndex() : 0;
    return one == two ? 0 : (exchange ? one < two : one > two) ? -1
                                                               : 1;
}
PointerEventDispatcher::Processor* PointerEventDispatcher::dispatchProcessor(Processor* processor) const {
    if (!RuntimeEventTarget::isNativeDispatch() || !processor->isScriptAdapter()) return processor;
    const auto found = _nativeNodes.find(processor->node());
    return found == _nativeNodes.end() ? nullptr : found->second.processor.get();
}

bool PointerEventDispatcher::sort() {
    const bool nativeOnly = RuntimeEventTarget::isNativeDispatch();
    if (!dirty() && _sortedNativeOnly == nativeOnly) return true;
    const auto count = _processors.size();
    for (size_t index = 0; index < count; ++index) {
        if (index >= _processors.size()) return false;
        auto* value = _processors[index];
        auto* selected = dispatchProcessor(value);
        if (!selected) {
            value->cachedCameraPriority = 0;
            continue;
        }
        if (!retainedCall(selected, [&] { return selected->refreshPriority(); })) return false;
        if (selected != value) value->cachedCameraPriority = selected->cachedCameraPriority;
    }
    std::vector<Node*> roots;
    size_t position = 0;
    for (auto* value : _processors) {
        value->cachedSortOrder = position++;
        auto* root = value->node();
        while (root && root->getParent()) root = root->getParent();
        auto found = std::find(roots.begin(), roots.end(), root);
        if (found == roots.end()) {
            value->cachedTreeOrder = roots.size();
            roots.push_back(root);
        } else
            value->cachedTreeOrder = found - roots.begin();
    }
    std::stable_sort(_processors.begin(), _processors.end(), [](Processor* a, Processor* b) { return compare(a, b) < 0; });
    _dirty = false;
    _sortedNativeOnly = nativeOnly;
    _revision = NodeEventProcessor::getInputOrderRevision();
    return true;
}
void PointerEventDispatcher::flush() {
    // Addition precedes removal. Hold each queue while add/remove can cancel
    // the opposite pending entry or release its final owner.
    auto additions = std::move(_add);
    _add.clear();
    for (auto* value : additions) {
        add(value);
        value->release();
    }
    auto removals = std::move(_remove);
    _remove.clear();
    for (auto* value : removals) {
        remove(value);
        value->release();
    }
}
bool PointerEventDispatcher::dispatch(Event& event, bool& next) {
    if (event.sourceType.empty()) event.sourceType = event.type;
    if (event.type == "touch-start" || event.type == "touch-move" || event.type == "touch-end" || event.type == "touch-cancel") {
        event.device = Event::Device::TOUCH;
        return touch(event, next);
    }
    if (event.type == "mouse-down" || event.type == "mouse-move" || event.type == "mouse-up" || event.type == "mouse-wheel" || event.type == "mouse-leave-window" || event.type == "mouse-enter-window") return mouse(event, next);
    next = true;
    return true;
}
bool PointerEventDispatcher::mouse(Event& event, bool& next) {
    ++_depth;
    if (!sort()) return false;
    next = true;
    const auto count = _processors.size();
    for (size_t i = 0; i < count && i < _processors.size(); ++i) {
        auto* processor = dispatchProcessor(_processors[i]);
        if (!processor) continue;
        bool stop = false;
        if (!retainedCall(processor, [&] {
                bool accepts = false, handled = false;
                if (!processor->enabled()) return true;
                if (!processor->accepts(false, accepts)) return false;
                if (!accepts) return true;
                if (!processor->handle(event, false, handled)) return false;
                if (handled) {
                    next = false;
                    if (event.readSwallow && !event.readSwallow(event)) return false;
                    stop = !event.preventSwallow;
                    if (!stop) {
                        event.preventSwallow = false;
                        if (event.writeSwallow && !event.writeSwallow(event)) return false;
                    }
                }
                return true;
            })) return false;
        if (stop) break;
    }
    if (_depth > 0) --_depth;
    if (_depth == 0) flush();
    return true;
}
bool PointerEventDispatcher::removeClaimed(size_t begin, double id) {
    const auto count = _processors.size();
    for (size_t i = begin; i < count; ++i) {
        if (i >= _processors.size()) return false;
        auto* processor = dispatchProcessor(_processors[i]);
        if (!processor) continue;
        if (!retainedCall(processor, [&] {
                size_t index = 0;
                bool found = false;
                return processor->claims(Claim::FIND, id, index, found) && (!found || processor->claims(Claim::REMOVE, id, index, found));
            })) return false;
    }
    return true;
}
bool PointerEventDispatcher::touch(Event& event, bool& next) {
    ++_depth;
    if (!sort()) return false;
    if (event.prepareTouch && !event.prepareTouch(event)) return false;
    if (!event.prepareTouch) event.setOriginalTouch(event.getTouch());
    const auto readId = [&] {
        if (event.readTouchId) return event.readTouchId(event);
        if (event.getOriginalTouch()) event.touchId = event.getOriginalTouch()->getID();
        return true;
    };
    next = true;
    const auto count = _processors.size();
    for (size_t i = 0; i < count && i < _processors.size(); ++i) {
        auto* processor = dispatchProcessor(_processors[i]);
        if (!processor) continue;
        bool stop = false;
        if (!retainedCall(processor, [&] {
                bool accepts = false, handled = false;
                size_t index = 0;
                if (!processor->enabled()) return true;
                if (!processor->accepts(true, accepts)) return false;
                if (!accepts) return true;
                if (event.type == "touch-start") {
                    if (!processor->handle(event, true, handled)) return false;
                    if (!handled) return true;
                    if (processor->enabled()) {
                        if (!readId()) return false;
                        if (!processor->claims(Claim::ADD, event.touchId, index, accepts)) return false;
                    } else if (!processor->cancel(event) || !processor->claims(Claim::CLEAR, 0, index, accepts))
                        return false;
                } else {
                    bool empty = false, found = false;
                    if (!processor->claims(Claim::EMPTY, 0, index, empty)) return false;
                    if (empty) return true;
                    if (!readId()) return false;
                    if (!processor->claims(Claim::FIND, event.touchId, index, found)) return false;
                    if (!found) return true;
                    if (!processor->handle(event, true, handled)) return false;
                    if (event.type == "touch-end" || event.type == "touch-cancel") {
                        if (!processor->claims(Claim::REMOVE, 0, index, found)) return false;
                        if (event.readSwallow && !event.readSwallow(event)) return false;
                        if (!event.preventSwallow) {
                            if (!readId()) return false;
                            if (!removeClaimed(i + 1, event.touchId)) return false;
                        }
                    }
                }
                next = false;
                if (event.readSwallow && !event.readSwallow(event)) return false;
                stop = !event.preventSwallow;
                if (!stop) {
                    event.preventSwallow = false;
                    if (event.writeSwallow && !event.writeSwallow(event)) return false;
                }
                return true;
            })) return false;
        if (stop) break;
    }
    if (_depth > 0) --_depth;
    if (_depth == 0) flush();
    return true;
}
void PointerEventDispatcher::clear() {
    setHovered(nullptr);
    // Release only after all entries have been removed from authoritative state.
    auto current = std::move(_processors), additions = std::move(_add), removals = std::move(_remove);
    auto native = std::move(_nativeNodes);
    _nativeNodes.clear();
    _processors.clear();
    _add.clear();
    _remove.clear();
    _depth = 0;
    _dirty = false;
    for (const auto* list : {&current, &additions, &removals})
        for (auto* value : *list) {
            auto* input = value->node()->getRuntimeEventProcessor(false);
            if (input && input->getPointerDispatcher() == this) input->setPointerDispatcher(nullptr);
        }
    for (auto* value : current) value->release();
    for (auto* value : additions) value->release();
    for (auto* value : removals) value->release();
    for (auto& entry : native) entry.second.processor.reset();
}
} // namespace cc
