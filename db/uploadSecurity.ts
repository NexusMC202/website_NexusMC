export class UploadError extends Error {constructor(public code:string,public status:number){super(code);}}
/** Content-Length is only an early rejection hint; actual stream bytes are authoritative. */
export async function boundedBody(request:Request,limit:number):Promise<Uint8Array>{
 const declared=request.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||!Number.isSafeInteger(Number(declared))))throw new UploadError('INVALID_LENGTH',400);
 if(declared!==null&&Number(declared)>limit)throw new UploadError('BODY_TOO_LARGE',413);
 const reader=request.body?.getReader();if(!reader)throw new UploadError('EMPTY_BODY',400);
 const chunks:Uint8Array[]=[];let size=0;const deadline=Date.now()+15000;
 try{while(true){let timer:ReturnType<typeof setTimeout>|undefined;const next=await Promise.race([reader.read(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new UploadError('BODY_TIMEOUT',408)),Math.max(1,deadline-Date.now()));})]).finally(()=>clearTimeout(timer));if(next.done)break;size+=next.value.length;if(size>limit)throw new UploadError('BODY_TOO_LARGE',413);chunks.push(next.value);}}
 catch(e){void reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
}
export async function uploadLimit(db:D1Database,owner:string,kind:string,limit:number){
 await db.prepare('DELETE FROM upload_rate_limits WHERE bucket IN (SELECT bucket FROM upload_rate_limits WHERE expires_at<? LIMIT 100)').bind(Date.now()).run();
 const now=Date.now(),window=Math.floor(now/60000);const key=kind+':'+owner+':'+window;
 const row=await db.prepare('INSERT INTO upload_rate_limits(bucket,hits,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits').bind(key,(window+1)*60000,limit).first();
 if(!row)throw new UploadError('UPLOAD_RATE_LIMITED',429);
}

/** Bound part count before the multipart parser allocates a File per part. */
export function singleMultipartPart(request:Request,bytes:Uint8Array){
 const contentType=request.headers.get('content-type')??'';if(!/^multipart\/form-data(?:;|$)/i.test(contentType))throw new UploadError('MULTIPART_REQUIRED',415);
 const boundary=contentType.match(/;\s*boundary=(?:"([^"\r\n]+)"|([^;\s]+))/i);const value=boundary?.[1]??boundary?.[2];
 if(!value||value.length>70||!/^[A-Za-z0-9'()+_,.\/:=?-]+$/.test(value))throw new UploadError('INVALID_MULTIPART_BOUNDARY',400);
 const body=Buffer.from(bytes),marker=Buffer.from('--'+value);let cursor=0,count=0;
 while(true){const i=body.indexOf(marker,cursor);if(i<0)break;cursor=i+marker.length;
 if(i!==0&&(body[i-2]!==13||body[i-1]!==10))continue;
 if(!((body[cursor]===13&&body[cursor+1]===10)||(body[cursor]===45&&body[cursor+1]===45)))continue;
 if(++count>2)throw new UploadError('ONE_SKIN_REQUIRED',400);
 }
 if(count!==2)throw new UploadError('INVALID_MULTIPART',400);
}
