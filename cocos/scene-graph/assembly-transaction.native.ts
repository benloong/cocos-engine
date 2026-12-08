/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */

type Undo = () => void;
let assembly: Undo[] | undefined;

export function withNodeAssembly<T> (prepare: () => T): T {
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

export function recordAssemblyUndo (undo: Undo): void {
    assembly?.push(undo);
}
