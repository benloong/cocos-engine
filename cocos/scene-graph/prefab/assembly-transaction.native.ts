/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */

import { isValid } from '../../core';
import type { Component } from '../component';
import type { Node } from '../node';

type Undo = () => void;
let assembly: Undo[] | undefined;

export function withPrefabAssembly<T> (prepare: () => T): T {
    const outer = assembly;
    const undo = assembly ??= [];
    const start = undo.length;
    try {
        return prepare();
    } catch (error) {
        while (undo.length > start) {
            const revert = undo.pop()!;
            try { revert(); } catch {
                // Continue restoring independent changes and propagate the preparation error.
            }
        }
        throw error;
    } finally {
        assembly = outer;
    }
}

export function recordPrefabUndo (undo: Undo): void {
    assembly?.push(undo);
}

export function savePrefabComponents (node: Node): void {
    if (!assembly) return;
    const previous = node.getWritableComponents().slice();
    recordPrefabUndo(() => restoreComponents(node, previous));
}

function restoreComponents (node: Node, previous: Component[]): void {
    const current = node.getWritableComponents();
    if (current.length === previous.length && previous.every((component, i) => current[i] === component)) return;
    current.splice(0, current.length, ...previous);
}

export function savePrefabRoot (node: Node): void {
    if (!assembly || node.activeInHierarchy) return;
    const children = node.children.slice();
    const components = node.getWritableComponents().slice();
    const { name, active, layer, mobility, parent, prefab, _objFlags, _static } = node;
    const siblingIndex = node.getSiblingIndex();
    const position = node.position.clone();
    const rotation = node.rotation.clone();
    const scale = node.scale.clone();
    // Keep script-side PrefabInfo and the exact native flags of the placeholder.
    recordPrefabUndo(() => {
        (node as unknown as { _prefab: typeof prefab })._prefab = prefab;
        node.name = name;
        node.layer = layer;
        node.mobility = mobility;
        node._static = _static;
        node.setRTS(rotation, position, scale);
        if (node.parent !== parent) node.parent = parent;
        if (parent) node.setSiblingIndex(siblingIndex);
        node.active = active;
        node._objFlags = _objFlags;
    });
    recordPrefabUndo(() => {
        const created = node.getWritableComponents().filter(component => !components.includes(component));
        restoreComponents(node, components);
        for (const component of created) if (isValid(component)) component._destroyImmediate();
    });
    recordPrefabUndo(() => {
        const created = node.children.filter(child => !children.includes(child));
        for (const child of created) child.removeFromParent();
        for (const [index, child] of children.entries()) {
            if (child.parent !== node) child.parent = node;
            child.setSiblingIndex(index);
        }
        for (const child of created) if (isValid(child)) child._destroyImmediate();
    });
}

export function assignPrefabOverride (owner: any, key: PropertyKey, value: any, readPrevious = (): any => owner[key]): void {
    if (assembly) {
        if (Array.isArray(owner) && key === 'length') {
            const descriptors = Object.getOwnPropertyDescriptors(owner);
            recordPrefabUndo(() => Object.defineProperties(owner, descriptors));
        } else {
            const hadOwn = Object.prototype.hasOwnProperty.call(owner, key);
            const previous = readPrevious();
            recordPrefabUndo(() => {
                owner[key] = previous;
                if (!hadOwn) delete owner[key];
            });
        }
    }
    owner[key] = value;
}
