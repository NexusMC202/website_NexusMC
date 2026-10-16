"use client";
import {useI18n} from './i18n/provider';


import Link from "next/link";
import { useState } from "react";

import { NexusAppShell } from "./platform/app-shell";

/** Compatibility entry point used by existing pages; their content stays intact. */
export function SiteHeader({ light = false }: { light?: boolean }) {
  return <NexusAppShell light={light} />;
}

export function ServerStatus() {
 const {t} = useI18n();

  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard?.writeText("play.flux-productions.com");
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return <button className="server-chip" onClick={copy}><i /><span>{t("СЕРВЕР В СЕТИ")}<small>{copied ? t("IP СКОПИРОВАН") : "play.flux-productions.com"}</small></span><b>7<em>/15</em></b></button>;
}

const creators = [
  ["01", "YOUTUBE", "YouTube игроков", "night", "/stories/youtube"],
  ["02", "TWITCH", "Прямой эфир", "field", "/stories/twitch"],
  ["03", "VIDEO", "Видеоархив", "lake", "/stories/videos"],
  ["04", "APPLY", "Стать автором", "river", "/stories/apply"],
];

export function CreatorStack() {
 const {t} = useI18n();

  const [active, setActive] = useState(0);
  return (
    <div className="paper-orbit">
      <div className="orbit-ring" />
      {creators.map(([n, type, title, image, href], i) => (
        <Link key={n} href={href} className={`paper-card ${image} ${active === i ? "active" : ""}`} style={{ "--i": i } as React.CSSProperties}
          onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}>
          <span>{n} / {type}</span><strong>{t(title)}</strong><small>{t("ОТКРЫТЬ ↗")}</small>
        </Link>
      ))}
      <div className="orbit-label"><small>{t("CREATOR FILES")}</small><b>{t("ГОЛОСА")}<br />NEXUS</b><span>0{active + 1} / 04</span></div>
    </div>
  );
}

export function FluxFooter() {
 const {t} = useI18n();

  return (
    <footer className="flux-footer">
      <p>{t("СЕТЬ МИРОВ")}</p><h2>NE<span>X</span>US</h2>
      <div><span>© 2026 ForceCore Production</span><a href="https://discord.gg/7f2XJXGCwA">DISCORD ↗</a><a href="https://t.me/+UtquhK9n3kdjZGMy">TELEGRAM ↗</a></div>
    </footer>
  );
}
