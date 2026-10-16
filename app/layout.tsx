/* eslint-disable @next/next/no-sync-scripts -- parser-time same-origin theme selection prevents a saved-theme flash; no inline script or policy weakening. */
import type { Metadata } from "next";
import "./globals.css";
import "./design/tokens.css";
import "./platform/shell.css";

import "./spatial-experience.css";
import "./light-experience.css";
import { NexusPublicHeader } from "./platform/public-header";
import { NexusPageTransition } from "./platform/page-transition";
import "./platform/global-background.css";
import "./visual-polish.css";
import "./obsidian.css";
import "./onboarding.css";
import './i18n/controls.css';
import {GlobalBackground} from "./platform/global-background";
import {LocaleProvider} from './i18n/provider';
import {requestLocale,serverTranslator} from './i18n/server';
import { LanguageRuntime } from "./language-runtime";

const baseMetadata: Metadata = {
  metadataBase: new URL("https://nexusmc.flux-productions.com"),
  title: {
    default: "NEXUS — GEARMORPH & AURION",
    template: "%s — NEXUS",
  },
  description:
    "NEXUS — лаунчер и сеть Minecraft-миров GEARMORPH и AURION от ForceCore Production",
  icons: {
    icon: [
      { url: "/favicon.ico?v=3", type: "image/x-icon", sizes: "32x32" },
      { url: "/nexus-favicon.png?v=3", type: "image/png", sizes: "1024x1024" },
    ],
    shortcut: "/favicon.ico?v=3",
    apple: "/nexus-favicon.png",
  },
  openGraph: {
    title: "NEXUS — GEARMORPH & AURION",
    description: "Два Minecraft-мира. Одна история.",
    images: [{ url: "/gearmorph-world.png", width: 1672, height: 939, alt: "GEARMORPH — Minecraft сервер" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "NEXUS — GEARMORPH & AURION",
    description: "Два Minecraft-мира. Одна история.",
    images: ["/gearmorph-world.png"],
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale} data-theme="light" suppressHydrationWarning>
      <head>{/* Parser-time same-origin script prevents persisted-theme flash. */}<script src="/locale-init.js" /><script src="/theme-init.js" /></head>
      <body><LocaleProvider locale={locale}><GlobalBackground/><LanguageRuntime /><NexusPublicHeader/><NexusPageTransition>{children}</NexusPageTransition></LocaleProvider></body>
    </html>
  );
}



export async function generateMetadata():Promise<Metadata>{const t=await serverTranslator();return {...baseMetadata,description:t(String(baseMetadata.description)),openGraph:{...baseMetadata.openGraph,description:t('Два Minecraft-мира. Одна история.')},twitter:{...baseMetadata.twitter,description:t('Два Minecraft-мира. Одна история.')}}}
