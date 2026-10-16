import releaseEnvelope from "../../../launcher-release.json";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  // Local release preparation only: never advertises an unsigned candidate for installation.
  if (params.get("channel") === "candidate") {
    return Response.json({...releaseEnvelope.release, available:false, manualUpdateRequired:true}, {headers:{"Cache-Control":"no-store"}});
  }
  const platform = params.get("platform") ?? "windows";
  const arch = params.get("arch") === "x64" ? "x64" : "arm64";
  const userAgent = request.headers.get("user-agent") ?? "";
  const launcherVersion = userAgent.match(/NEXUS-Launcher\/(\d+\.\d+\.\d+)/i)?.[1];

  // Releases before 0.9.17 contain the updater that may restart the old EXE
  // when Windows refuses an in-place replacement.  Offering another update to
  // those clients creates an endless download loop.  Let them start normally;
  // they can perform the single required manual migration from the
  // download page. Versions 0.9.17–0.9.21 can migrate automatically;
  // 0.9.23 enforces registered NEXUS identities and removes offline Player mode.
  if (platform === "windows" && launcherVersion) {
    const parts = launcherVersion.split(".").map(Number);
    const numeric = (parts[0] ?? 0) * 1_000_000 + (parts[1] ?? 0) * 1_000 + (parts[2] ?? 0);
    if (numeric < 9_024) {
      return Response.json({
        platform: "windows",
        available: false,
        version: "0.9.24",
        manualUpdateRequired: true,
        downloadPage: "https://nexusmc.flux-productions.com/download",
        notes: "Версию 0.9.24 необходимо один раз установить вручную. Следующие версии будут обновляться автоматически.",
      }, { headers: { "Cache-Control": "no-store" } });
    }
  }
  if (platform === "macos" || platform === "darwin") {
    const hashes = {
      arm64: "897d972dc8434086d6a4e041cb40beb4b7c4ad21ea41e2cd5bacfe794be086cc",
      x64: "fd0571740b3a65847656a0d2fb3e61f52311d4f78ed4ab329f3c85fe0f5996a2",
    };
    return Response.json({
      platform: "macos",
      arch,
      available: true,
      version: "0.9.6",
      url: `https://nexusmc-site.robloxksergg.workers.dev/api/launcher/download/NEXUS-Launcher-macOS-${arch}.dmg`,
      sha256: hashes[arch],
      notes: "Первая нативная версия NEXUS Launcher для macOS.",
    }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
  }
  if (platform !== "windows") {
    return Response.json({
      platform,
      available: false,
      version: "0.9.23",
      notes: "Сборка для этой платформы ещё не опубликована.",
    }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
  }
  return Response.json(releaseEnvelope, {
    headers: { "Cache-Control": "no-store", "Vary": "User-Agent" },
  });
}
