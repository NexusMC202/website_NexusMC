import {deflateSync} from 'node:zlib';
const crc=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
const chunk=(type,bytes)=>{const b=Buffer.alloc(bytes.length+12);b.writeUInt32BE(bytes.length);b.write(type,4);Buffer.from(bytes).copy(b,8);b.writeUInt32BE(crc(b.subarray(4,b.length-4)),b.length-4);return b;};
export function skinBytes(height=64){const header=Buffer.alloc(13);header.writeUInt32BE(64);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;const scan=Buffer.alloc((1+64*4)*height);return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);}
export {chunk};
