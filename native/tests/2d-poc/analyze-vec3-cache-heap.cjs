'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const [snapshotFile, outputFile] = process.argv.slice(2); assert.ok(snapshotFile && outputFile);
const bytes = fs.readFileSync(snapshotFile), heap = JSON.parse(bytes), { nodes, edges, strings } = heap;
const nf = heap.snapshot.meta.node_fields, ef = heap.snapshot.meta.edge_fields, ns = nf.length, es = ef.length;
const nt = heap.snapshot.meta.node_types[nf.indexOf('type')], et = heap.snapshot.meta.edge_types[ef.indexOf('type')];
const name = nf.indexOf('name'), type = nf.indexOf('type'), id = nf.indexOf('id'), count = nf.indexOf('edge_count');
const edgeType = ef.indexOf('type'), edgeName = ef.indexOf('name_or_index'), to = ef.indexOf('to_node');
const size = nodes.length / ns, offsets = new Uint32Array(size + 1), targets = [];
const describe = index => ({ index, id: nodes[index * ns + id], type: nt[nodes[index * ns + type]], name: strings[nodes[index * ns + name]] });
const label = index => ['element', 'hidden'].includes(et[edges[index + edgeType]]) ? edges[index + edgeName] : strings[edges[index + edgeName]];
for (let node = 0; node < size; ++node) {
    offsets[node + 1] = offsets[node] + nodes[node * ns + count] * es;
    for (let edge = offsets[node]; edge < offsets[node + 1]; edge += es) if (label(edge) === '__vec3CacheProbe') targets.push({ node, marker: strings[nodes[edges[edge + to] + name]] });
}
const parents = new Int32Array(size).fill(-1), incoming = new Int32Array(size).fill(-1), queue = new Uint32Array(size); let head = 0, tail = 1; queue[0] = 0; parents[0] = 0;
while (head < tail) {
    const node = queue[head++];
    for (let edge = offsets[node]; edge < offsets[node + 1]; edge += es) {
        if (et[edges[edge + edgeType]] === 'weak') continue;
        const child = edges[edge + to] / ns;
        if (parents[child] !== -1) continue;
        parents[child] = node; incoming[child] = edge; queue[tail++] = child;
    }
}
const result = { snapshotFile, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), nodes: size, reachable: tail,
    targets: targets.map(target => {
        const path = []; let node = target.node;
        while (parents[node] >= 0 && node !== 0) { const edge = incoming[node]; path.push({ ...describe(node), via: label(edge), edgeType: et[edges[edge + edgeType]] }); node = parents[node]; }
        return { ...target, object: describe(target.node), reachable: parents[target.node] >= 0, path: path.reverse() };
    }) };
fs.writeFileSync(outputFile, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
