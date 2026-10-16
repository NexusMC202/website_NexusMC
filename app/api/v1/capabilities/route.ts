import { apiError, jsonResponse, limits, principal, requestId } from "../../../../db/controlPlane";
export async function GET(request:Request){const id=requestId(request);try{const actor=await principal(request);return jsonResponse({roles:actor.roles,capabilities:actor.capabilities,limits,environment:process.env.NEXUS_ENVIRONMENT??"production"},200,id)}catch(e){return apiError(e,id)}}
