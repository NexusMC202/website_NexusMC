/** Store IDs/scopes are proposals, absent from the normative v1.6.2 matrix.
 * No identity, legacy admin flag, request body or HTTP method can enable them.
 * Replace this gate only after policy approval and a server-side evaluator.
 */
export function unapprovedStoreOperation(request: Request): Response {
  void request;
  return Response.json({ error: "RBAC_POLICY_UNAPPROVED" }, {
    status: 403,
    headers: { "Cache-Control": "no-store" },
  });
}
