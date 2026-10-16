import {approvedServiceURL,serviceFetch} from './serviceTransport';
import { env } from "cloudflare:workers";
import { createHash } from "node:crypto";

type ServerEnv = {
  BISQUIT_API_TOKEN?: string;
  BISQUIT_SERVER_ID?: string;
  BISQUIT_PANEL_URL?: string;
};

export function offlineMinecraftUuid(minecraftNick: string): string {
  const digest = createHash("md5").update(`OfflinePlayer:${minecraftNick}`, "utf8").digest();
  digest[6] = (digest[6] & 0x0f) | 0x30;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Add a verified NEXUS identity using the offline UUID used by the launcher. */
export async function allowMinecraftNick(minecraftNick:string):Promise<void>{
 if(!/^[A-Za-z0-9_]{3,16}$/.test(minecraftNick))throw Error('INVALID_MINECRAFT_NICK');
 // Whole-file REST overwrite has no CAS across Workers or external writers.
 // Closed until an authoritative idempotent provider implements WhitelistProvider.
 throw Error('WHITELIST_PROVIDER_CONTRACT_REQUIRED');
}
export async function renameMinecraftNick(previousNick:string,minecraftNick:string):Promise<void>{
 if(!/^[A-Za-z0-9_]{3,16}$/.test(previousNick)||!/^[A-Za-z0-9_]{3,16}$/.test(minecraftNick))throw Error('INVALID_MINECRAFT_NICK');
 throw Error('WHITELIST_PROVIDER_CONTRACT_REQUIRED');
}

export async function runMinecraftCommand(command:string):Promise<void>{
  if(!/^[a-z0-9_:\- .]{1,180}$/i.test(command))throw new Error("invalid Minecraft command");
  const serverEnv=env as unknown as ServerEnv;
  const panel=approvedServiceURL(serverEnv.BISQUIT_PANEL_URL??'https://mgr.bisquit.host',['https://mgr.bisquit.host']);
  if(panel.pathname!=='/'||panel.search)throw Error('SERVICE_ORIGIN_REJECTED');
  const token=serverEnv.BISQUIT_API_TOKEN,serverId=serverEnv.BISQUIT_SERVER_ID;
  if(!token||!serverId)throw new Error("Minecraft server integration is not configured");
  const response=await serviceFetch(`${panel.origin}/api/client/servers/${encodeURIComponent(serverId)}/command`,{method:"POST",headers:{Authorization:`Bearer ${token}`,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({command})},['https://mgr.bisquit.host']);
  if(!response.ok)throw new Error(`Minecraft command returned HTTP ${response.status}`);
}
