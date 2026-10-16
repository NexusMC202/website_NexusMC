/** No legacy flag, service key or claimed role can open an unimplemented staff workflow. */
export function legacyStaffDenied(){return Response.json({error:'RBAC_STAFF_DISABLED'},{status:403,headers:{'Cache-Control':'no-store'}});}
