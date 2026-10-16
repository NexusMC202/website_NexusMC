import {inflateSync} from 'node:zlib';
const signature=[137,80,78,71,13,10,26,10];
const channels:Record<number,number>={0:1,2:3,3:1,4:2,6:4};
const depths:Record<number,number[]>={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
const crcTable=Uint32Array.from({length:256},(_,v)=>{let c=v;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0;});
function crc(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];return (c^0xffffffff)>>>0;}
const paeth=(a:number,b:number,c:number)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
/** Bounded PNG decode validation: CRC/order/zlib/exact scanlines/filter/palette, including Adam7.
 * Does not claim to secure every downstream third-party decoder. No ancillary inflation.
 */
export function validSkinPng(bytes:Uint8Array):boolean{
 try{
 if(bytes.length<57||bytes.length>2*1024*1024||signature.some((v,i)=>bytes[i]!==v))return false;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let offset=8,count=0,width=0,height=0,depth=0,color=0,interlace=0,palette=0,seenData=false,endedData=false,ended=false,seenTransparency=false;const chunks:Uint8Array[]=[];
 while(offset<bytes.length){if(++count>256||offset+12>bytes.length)return false;const length=view.getUint32(offset);if(length>bytes.length-offset-12)return false;const type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));if(!/^[A-Za-z]{4}$/.test(type)||type[2]!==type[2].toUpperCase())return false;
 if(crc(bytes.subarray(offset+4,offset+8+length))!==view.getUint32(offset+8+length))return false;
 const data=bytes.subarray(offset+8,offset+8+length);
 if(count===1&&type!=='IHDR')return false;
 if(type==='IHDR'){if(count!==1||length!==13)return false;width=view.getUint32(offset+8);height=view.getUint32(offset+12);depth=data[8];color=data[9];interlace=data[12];if(width!==64||![32,64].includes(height)||!depths[color]?.includes(depth)||data[10]!==0||data[11]!==0||interlace>1)return false;}
 else if(type==='PLTE'){if(seenData||palette||[0,4].includes(color)||!length||length%3||length>768)return false;palette=length/3;if(color===3&&palette>2**depth)return false;}
 else if(type==='IDAT'){if(endedData||color===3&&!palette)return false;seenData=true;chunks.push(data);}
 else if(type==='IEND'){if(length||!seenData||offset+12!==bytes.length)return false;ended=true;offset+=12;break;}
 else{if(type[0]===type[0].toUpperCase()||['iCCP','zTXt','iTXt'].includes(type))return false;if(type==='tRNS'&&(seenTransparency||!length))return false;if(type==='tRNS')seenTransparency=true;if(type==='tRNS'&&(seenData||([0,2].includes(color)&&length!==(color===0?2:6))||color===3&&(!palette||length>palette)||[4,6].includes(color)))return false;if(seenData)endedData=true;}
 offset+=12+length;
 }
 if(!ended)return false;
 const passes=interlace?[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]:[[0,0,1,1]];
 const dimensions=passes.map(([x,y,dx,dy])=>[Math.max(0,Math.ceil((width-x)/dx)),Math.max(0,Math.ceil((height-y)/dy))]);
 const bits=channels[color]*depth,bpp=Math.max(1,Math.ceil(bits/8));const expected=dimensions.reduce((n,[w,h])=>n+(w&&h?(1+Math.ceil(w*bits/8))*h:0),0);
 const result:unknown=inflateSync(Buffer.concat(chunks),{maxOutputLength:expected,info:true});if(!result||typeof result!=='object'||!('buffer' in result)||!Buffer.isBuffer(result.buffer)||!('engine' in result)||!result.engine||typeof result.engine!=='object'||!('bytesWritten' in result.engine)||result.engine.bytesWritten!==chunks.reduce((n,c)=>n+c.length,0)||result.buffer.length!==expected)return false;const decoded=result.buffer;let pos=0;
 for(const [w,h] of dimensions){if(!w||!h)continue;const length=Math.ceil(w*bits/8);let previous=new Uint8Array(length);
 for(let row=0;row<h;row++){const filter=decoded[pos++];if(filter>4)return false;const current=new Uint8Array(length);
 for(let i=0;i<length;i++){const a=i>=bpp?current[i-bpp]:0,b=previous[i],c=i>=bpp?previous[i-bpp]:0;current[i]=(decoded[pos++]+([0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter]))&255;}
 if(color===3)for(let pixel=0;pixel<w;pixel++){const index=(current[Math.floor(pixel*depth/8)]>>>(8-depth-(pixel*depth%8)))&((1<<depth)-1);if(index>=palette)return false;}
 previous=current;}}
 return pos===expected;
 }catch{return false;}
}
