import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";
import { Readable } from "node:stream";

export interface ArtifactStorage {
  put(key:string, body:ReadableStream|ArrayBuffer):Promise<{size:number}>;
  get(key:string):Promise<ReadableStream|null>;
  remove(key:string):Promise<void>;
}

export class R2ArtifactStorage implements ArtifactStorage {
  constructor(private bucket:R2Bucket){}
  async put(key:string,body:ReadableStream|ArrayBuffer){const value=await this.bucket.put(key,body);if(!value)throw new Error("R2 write failed");return {size:value.size}}
  async get(key:string){return (await this.bucket.get(key))?.body??null}
  async remove(key:string){await this.bucket.delete(key)}
}

/** Development-only adapter. Its root is pinned by construction and it is never imported by Worker routes. */
export class FilesystemArtifactStorage implements ArtifactStorage {
  constructor(private root:string){}
  private path(key:string){const clean=normalize(key).replace(/^([/\\])+/,"");const value=join(this.root,clean);if(!value.startsWith(join(this.root,"." ).slice(0,-1)))throw new Error("unsafe artifact key");return value}
  async put(key:string,body:ReadableStream|ArrayBuffer){const target=this.path(key);await mkdir(dirname(target),{recursive:true});if(body instanceof ArrayBuffer){await import("node:fs/promises").then(x=>x.writeFile(target,new Uint8Array(body)))}else{const writer=createWriteStream(target);for await(const chunk of body as unknown as AsyncIterable<Uint8Array>)if(!writer.write(chunk))await new Promise<void>(r=>writer.once("drain",()=>r()));writer.end();await new Promise<void>((r,j)=>writer.once("finish",r).once("error",j))}return {size:(await stat(target)).size}}
  async get(key:string){try{return Readable.toWeb(createReadStream(this.path(key))) as ReadableStream}catch{return null}}
  async remove(key:string){await import("node:fs/promises").then(x=>x.unlink(this.path(key)).catch(()=>undefined))}
}
