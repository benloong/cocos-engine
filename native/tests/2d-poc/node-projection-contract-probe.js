try {
    (function () {
        const check = (value, name) => { if (!value) throw Error(name); };
        // This probe loads raw bindings without the TS shell callbacks.
        jsb.Node.prototype._onLocalPositionRotationScaleUpdated = function () {};
        jsb.Node.prototype._onReAttach = function () {};
        const parent = new jsb.Node('projection parent');
        const node = new jsb.Node('projection child');
        const first = node._initAndReturnSharedBuffer();
        check(first instanceof ArrayBuffer && first.byteLength === 36, 'original shared memory layout');
        check(node._initAndReturnSharedBuffer() === first, 'same view identity');
        const words = new Uint32Array(first, 0, 3);
        node.setLayer(0x12345678);
        check(words[1] === 0x12345678, 'native write visible to view');
        words[1] = 0x456789AB;
        check(node.getLayer() === 0x456789AB, 'view write visible to native');
        node.setParent(parent);
        check(node.getParent() === parent && node.getParent() === node.getParent(), 'opaque wrapper identity round trip');
        check(typeof node.getSharedMemoryData === 'undefined' && typeof node.SHARED_MEMORY_BYTE_LENGTH === 'undefined', 'native projection details hidden');
        console.log('NODE_PROJECTION_CONTRACT_OK layout=true sharedIdentity=true bidirectional=true wrapperIdentity=true hidden=true');
        return 'OK';
    })();
} catch (error) {
    console.log('NODE_PROJECTION_CONTRACT_FAILED ' + error.stack);
    throw error;
}
