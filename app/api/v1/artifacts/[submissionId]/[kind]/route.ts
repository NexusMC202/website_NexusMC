import { env } from "cloudflare:workers";
import { apiError, ApiError, artifacts, requestId } from "../../../../../../db/controlPlane";

const CONTENT_TYPES: Record<string, string> = {
  CLIENT: "application/zip",
  SERVER: "application/json; charset=utf-8",
  ICON: "image/png",
  BANNER: "image/png",
  POSTER: "image/png",
  VIDEO: "video/mp4",
};

export async function GET(request: Request, { params }: { params: Promise<{ submissionId: string; kind: string }> }) {
  const rid = requestId(request);
  try {
    if (process.env.NEXUS_ENVIRONMENT !== "staging") {
      throw new ApiError("NOT_FOUND", "Staging artifacts are disabled", 404);
    }
    const { submissionId, kind: rawKind } = await params;
    const kind = rawKind.toUpperCase();
    if (!(kind in CONTENT_TYPES)) throw new ApiError("ARTIFACT_NOT_FOUND", "Artifact is unavailable", 404);
    const row = await env.DB.prepare(
      "SELECT a.object_key,a.size,a.sha256 FROM submission_artifacts a " +
      "JOIN world_submissions s ON s.id=a.submission_id " +
      "WHERE a.submission_id=? AND a.kind=? AND s.state='PUBLISHED'"
    ).bind(submissionId, kind).first<{ object_key: string; size: number; sha256: string }>();
    if (!row) throw new ApiError("ARTIFACT_NOT_FOUND", "Artifact is unavailable", 404);
    const object = await artifacts().get(row.object_key);
    if (!object) throw new ApiError("ARTIFACT_NOT_FOUND", "Artifact is unavailable", 404);
    return new Response(object.body, { headers: {
      "Content-Type": CONTENT_TYPES[kind],
      "Content-Length": String(object.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "ETag": object.httpEtag,
      "X-Content-Sha256": row.sha256,
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    return apiError(error, rid);
  }
}
