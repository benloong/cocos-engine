'use strict';
const z = require('node:zlib');
module.exports = function createPipelineLayoutCorpus() {
let seed=20261128; const random=()=> { seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0; };
const cases=[];
for(const size of [0,1,2,8,257,32700,32767,32768,32769,65535,65536,65537,100000,1000000]) for(const pattern of [0,1,2]) {
 const plain=Buffer.alloc(size); for(let i=0;i<size;i++) plain[i]=pattern===0?65:pattern===1?i%251:random()&255;
 for(const [level,strategy] of [[0,z.constants.Z_DEFAULT_STRATEGY],[1,z.constants.Z_DEFAULT_STRATEGY],[6,z.constants.Z_DEFAULT_STRATEGY],[9,z.constants.Z_FIXED],[6,z.constants.Z_HUFFMAN_ONLY]]) {
  const bytes=z.deflateSync(plain,{level,strategy});cases.push({size,pattern,level,strategy,bytes});
  if(level===6&&strategy===z.constants.Z_DEFAULT_STRATEGY) {
   cases.push({size,pattern,level,strategy,variant:'no-adler',bytes:bytes.subarray(0,bytes.length-4)});
   const broken=Buffer.from(bytes);broken[broken.length-1]^=255;cases.push({size,pattern,level,strategy,variant:'bad-adler',bytes:broken});
  }
 }
}
for(let i=0;i<100;i++) { const size=random()%250000, plain=Buffer.alloc(size);for(let j=0;j<size;j++)plain[j]=random()%((i%16)+1);cases.push({size,fuzz:i,bytes:z.deflateSync(plain,{level:i%10})}); }
for(const bytes of [[],[0],[120,0],[120,32],[120,156],[120,156,3,0],[120,156,255,255,255,255]]) cases.push({malformed:true,bytes:Buffer.from(bytes)});
const original=cases.slice(0,30);
for(const [index,c] of original.entries()) for(const trim of [1,2,4,5]) if(c.bytes.length>trim) cases.push({truncated:index,trim,bytes:c.bytes.subarray(0,c.bytes.length-trim)});
return cases;
};
