import { env } from "cloudflare:workers";
import { launcherDownloadAccess } from '../../../../../db/downloadAccess';

const FILES: Record<string, { key: string; type: string }> = {
  "NexusLauncher-0.9.24.exe": {
    key: "launcher/0.9.24/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NexusSetup-0.9.24.exe": {
    key: "launcher/0.9.24/NexusSetup.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NEXUS-Launcher-v0.9.24.zip": {
    key: "launcher/0.9.24/NEXUS-Launcher-v0.9.24.zip",
    type: "application/zip",
  },
  "NexusLauncher.exe": {
    key: "launcher/0.9.23/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NexusLauncher-0.9.23.exe": {
    key: "launcher/0.9.23/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NEXUS-Launcher-v0.9.23.zip": {
    key: "launcher/0.9.23/NEXUS-Launcher-v0.9.23.zip",
    type: "application/zip",
  },
  "NexusLauncher-0.9.22.exe": {
    key: "launcher/0.9.22/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NEXUS-Launcher-v0.9.22.zip": {
    key: "launcher/0.9.22/NEXUS-Launcher-v0.9.22.zip",
    type: "application/zip",
  },
  "NEXUS-Launcher.zip": {
    key: "launcher/0.9.23/NEXUS-Launcher-v0.9.23.zip",
    type: "application/zip",
  },
  "NexusLauncher-0.9.20.exe": {
    key: "launcher/0.9.20/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NexusLauncher-0.9.18.exe": {
    key: "launcher/0.9.18/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NexusLauncher-0.9.17.exe": {
    key: "launcher/0.9.17/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NEXUS-Launcher-Portable-v0.9.17.zip": {
    key: "launcher/0.9.17/NEXUS-Launcher-Portable-v0.9.17.zip",
    type: "application/zip",
  },
  "NexusLauncher-0.9.14.exe": {
    key: "launcher/0.9.14/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NEXUS-Launcher-Portable-v0.9.14.zip": {
    key: "launcher/0.9.14/NEXUS-Launcher-Portable-v0.9.14.zip",
    type: "application/zip",
  },
  "NexusLauncher-0.9.13.exe": {
    key: "launcher/0.9.13/NexusLauncher.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  "NEXUS-Launcher-Portable-v0.9.13.zip": {
    key: "launcher/0.9.13/NEXUS-Launcher-Portable-v0.9.13.zip",
    type: "application/zip",
  },
  "NEXUS-Launcher-Portable-v0.9.11.zip": {
    key: "launcher/0.9.11/NEXUS-Launcher-Portable-v0.9.11.zip",
    type: "application/zip",
  },
  "NEXUS-Launcher-macOS-arm64.dmg": {
    key: "launcher/0.9.6/NEXUS-Launcher-macOS-arm64.dmg",
    type: "application/x-apple-diskimage",
  },
  "NEXUS-Launcher-macOS-arm64.zip": {
    key: "launcher/0.9.6/NEXUS-Launcher-macOS-arm64.zip",
    type: "application/zip",
  },
  "NEXUS-Launcher-macOS-x64.dmg": {
    key: "launcher/0.9.6/NEXUS-Launcher-macOS-x64.dmg",
    type: "application/x-apple-diskimage",
  },
  "NEXUS-Launcher-macOS-x64.zip": {
    key: "launcher/0.9.6/NEXUS-Launcher-macOS-x64.zip",
    type: "application/zip",
  },
};

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const access = await launcherDownloadAccess(_request);
  if (!access.allowed) return Response.json({error: access.status === 401 ? 'AUTH_REQUIRED' : 'DOWNLOAD_UNAVAILABLE'}, {
    status: access.status, headers: {'Cache-Control':'private, no-store', 'Vary':'Cookie'},
  });
  const { file } = await context.params;
  let clean: string;
  try { clean = decodeURIComponent(file); } catch { return new Response(null, {status:400,headers:{'Cache-Control':'private, no-store'}}); }
  const configured = Object.hasOwn(FILES,clean) ? FILES[clean] : undefined;
  if (!configured) return new Response(null, { status: 404, headers:{'Cache-Control':'private, no-store'} });
  let object;
  try { object = await env.SKINS.get(configured.key); }
  catch { return Response.json({error:'DOWNLOAD_UNAVAILABLE'}, {status:503,headers:{'Cache-Control':'private, no-store'}}); }
  if (!object) return new Response(null, { status: 404, headers:{'Cache-Control':'private, no-store'} });
  return new Response(object.body, { headers: {
    "Content-Type": configured.type,
    "Content-Length": String(object.size),
    "Content-Disposition": `attachment; filename="${clean}"`,
    "Cache-Control": "private, no-store",
    "Vary": "Cookie",
    "ETag": object.httpEtag,
    "X-Content-Type-Options": "nosniff",
  } });
}
