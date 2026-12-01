'use strict';
const fs = require('node:fs'), path = require('node:path');
function fingerprint(bytes) {
    let value = 14695981039346656037n;
    for (const byte of bytes) value = BigInt.asUintN(64, (value ^ BigInt(byte)) * 1099511628211n);
    return { length: bytes.length, hash: '0x' + value.toString(16) };
}
function verify(file) {
    const source = fs.readFileSync(path.resolve(__dirname, '../../cocos/bindings/manual/NativeNodeRuntime.cpp'), 'utf8');
    const table = /constexpr std::pair<size_t, uint64_t> GEOMETRY_SCRIPTS\[\]\{([\s\S]*?)\};/.exec(source);
    if (!table) throw Error('Native geometry SDK registry is missing');
    const value = fingerprint(fs.readFileSync(file)), entries = [...table[1].matchAll(/\{(\d+), UINT64_C\((0x[0-9a-f]+)\)\}/g)];
    if (!entries.some(row => Number(row[1]) === value.length && row[2] === value.hash)) throw Error('Native geometry SDK fingerprint is unregistered: ' + JSON.stringify(value) + '. Review SDK dependencies and register this exact bundle before Native frame validation.');
    console.log('NATIVE_SDK_FINGERPRINT_VERIFIED ' + JSON.stringify(value));
    return value;
}
module.exports = { fingerprint, verify };
if (require.main === module) {
    if (!process.argv[2]) throw Error('Expected Native cc.js path');
    verify(process.argv[2]);
}
