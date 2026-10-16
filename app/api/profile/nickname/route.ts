import { env } from "cloudflare:workers";
import { authenticatedUser, ensureAuthTables, readSessionId } from "../../../../db/auth";
import { offlineMinecraftUuid } from "../../../../db/minecraftServer";
import { nicknameIntent, NicknameIntentError } from "../../../../db/nicknameIntent";
import { canChangeNickname } from "../../../../db/nicknameAccess";

export async function PATCH(request: Request) {
  const origin=request.headers.get("origin");
  if(!origin || origin!==new URL(request.url).origin)return Response.json({error:"ORIGIN_REJECTED"},{status:403});
  if(request.headers.get("content-type")?.split(';')[0].trim().toLowerCase()!=="application/json")return Response.json({error:"JSON_REQUIRED"},{status:415});
  await ensureAuthTables();
  const user=await authenticatedUser(request),sessionId=readSessionId(request);
  if(!user || !sessionId)return Response.json({error:"AUTH_REQUIRED"},{status:401});
  if(!(await canChangeNickname(user.id, user.is_admin)))return Response.json({error:"NICKNAME_CHANGE_REQUIRED"},{status:403});
  try{
    const raw=await request.text();if(new TextEncoder().encode(raw).length>4096)throw new NicknameIntentError("BODY_TOO_LARGE",413);
    const body=JSON.parse(raw);
    if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).some(k=>k!=="minecraftNick") || typeof body.minecraftNick!=="string")throw new NicknameIntentError("INVALID_NICKNAME_INTENT",400);
    const nick=body.minecraftNick.trim();
    const result=await nicknameIntent(env.DB,{userId:String(user.id),sessionId,previousNick:user.minecraft_nick,nick,uuid:offlineMinecraftUuid(nick),key:request.headers.get("idempotency-key")??""});
    return Response.json(result,{status:result.state==="FINALIZED"?200:409,headers:{"Cache-Control":"no-store"}});
  }catch(error){
    const code=error instanceof NicknameIntentError?error.code:error instanceof SyntaxError?"INVALID_JSON":"NICKNAME_INTENT_UNAVAILABLE";
    return Response.json({error:code},{status:error instanceof NicknameIntentError?error.status:error instanceof SyntaxError?400:503,headers:{"Cache-Control":"no-store"}});
  }
}
