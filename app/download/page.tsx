import {translatedMetadata} from '../i18n/server';

import {serverTranslator} from '../i18n/server';
import type { Metadata } from "next";
import Link from "next/link";
import {headers} from 'next/headers';
import {launcherDownloadAccess} from '../../db/downloadAccess';
import {requestLocale} from '../i18n/server';
import { FluxFooter } from "../components";
import releaseEnvelope from "../launcher-release.json";

const pageMetadata: Metadata = {
  title: "Скачать лаунчер",
  description: "Скачайте официальный NEXUS Launcher для Windows и macOS.",
};
export async function generateMetadata(){return translatedMetadata(pageMetadata)}

const release = releaseEnvelope.release;
export const dynamic = 'force-dynamic';
const WINDOWS_SETUP_DOWNLOAD = "/api/launcher/download/NexusSetup-0.9.24.exe";
const WINDOWS_ZIP_DOWNLOAD = "/api/launcher/download/NEXUS-Launcher-v0.9.24.zip";
const DOWNLOAD_BASE = "/api/launcher/download";

export default async function DownloadPage() {
 const t = await serverTranslator();
 const requestHeaders = await headers();
 const access = await launcherDownloadAccess(new Request('https://download.invalid/download', {headers:{cookie:requestHeaders.get('cookie')??''}}));
 if (!access.allowed) {
   const en = await requestLocale() === 'en';
   return <main className="download-page nx-download-gate" id="nx-content"><section>
     <p className="nx-eyebrow">NEXUS / LAUNCHER</p>
     <h1>{en?'Your account comes first':'Сначала — аккаунт NEXUS'}</h1>
     <p>{access.status===503
       ?(en?'Downloads are temporarily unavailable. Please try again later.':'Загрузки временно недоступны. Попробуйте позже.')
       :(en?'Sign in or create an account to download the launcher.':'Войдите или создайте аккаунт, чтобы скачать лаунчер.')}</p>
     {access.status===401&&<Link className="nx-primary-link" href="/login">{en?'Sign in / Create account':'Войти / Создать аккаунт'}</Link>}
   </section></main>;
 }

  return <main className="download-page" id="nx-content">

    <section className="download-hero">
      <p>{t("OFFICIAL CLIENT / ForceCore Production")}</p>
      <h1>{t("ТВОЙ ВХОД")}<br />{t("В")} <span>NEXUS.</span></h1>
      <div className="download-intro">
        <p>{t("Официальный лаунчер устанавливает нужную версию Minecraft, проверяет сборки GEARMORPH и AURION и автоматически получает обновления.")}</p>
        <span>{t("ТЕКУЩАЯ ВЕРСИЯ · 0.9.24 · STABLE")}</span><a className="nx-primary-link" href="#launcher-downloads">{t("Выбрать загрузку ↓")}</a>
      </div>
    </section>

    <section className="platform-section" id="launcher-downloads">

      <header><p>{t("ВЫБЕРИТЕ ПЛАТФОРМУ / 03")}</p><h2>{t("СКАЧАТЬ")}<br />{t("ЛАУНЧЕР")}</h2></header>
      <div className="platform-grid">
        <article className="platform-card available">
          <div className="platform-number">01</div>
          <div className="platform-icon" aria-hidden="true">▦</div>
          <div><small>{t("ДОСТУПНО СЕЙЧАС")}</small><h3>WINDOWS</h3><p>Windows 10/11 · 64-bit<br />{t("Setup — обычная установка")}<br />{t("ZIP — portable-версия")}</p></div>
          <div className="download-options">
            <a href={WINDOWS_SETUP_DOWNLOAD}>{t("СКАЧАТЬ УСТАНОВЩИК")} <b>↓</b><small>{t("v0.9.24 · рекомендуется для всех пользователей")}</small></a>
            <a href={WINDOWS_ZIP_DOWNLOAD}>PORTABLE ZIP <b>↓</b><small>{t("v0.9.24 · распакуйте перед запуском")}</small></a>
          </div>
        </article>
        <article className="platform-card available macos-card">
          <div className="platform-number">02</div>
          <div className="platform-icon" aria-hidden="true">⌘</div>
          <div><small>{t("ДОСТУПНО СЕЙЧАС")}</small><h3>macOS</h3><p>{t("Нативные версии для Apple Silicon и Intel.")}<br />{t("DMG — установка · ZIP — обычный архив.")}</p></div>
          <div className="download-options macos-download-options">
            <a href={`${DOWNLOAD_BASE}/NEXUS-Launcher-macOS-arm64.dmg`}>APPLE DMG <b>↓</b><small>{t("M1 / M2 / M3 / M4 · РЕКОМЕНДУЕТСЯ")}</small></a>
            <a href={`${DOWNLOAD_BASE}/NEXUS-Launcher-macOS-arm64.zip`}>APPLE ZIP <b>↓</b><small>{t("M1 / M2 / M3 / M4 · ОБЫЧНЫЙ АРХИВ")}</small></a>
            <a href={`${DOWNLOAD_BASE}/NEXUS-Launcher-macOS-x64.dmg`}>INTEL DMG <b>↓</b><small>{t("Intel x64 · РЕКОМЕНДУЕТСЯ")}</small></a>
            <a href={`${DOWNLOAD_BASE}/NEXUS-Launcher-macOS-x64.zip`}>INTEL ZIP <b>↓</b><small>{t("Intel x64 · ОБЫЧНЫЙ АРХИВ")}</small></a>
          </div>
        </article>
        <article className="platform-card pending">
          <div className="platform-number">03</div>
          <div className="platform-icon" aria-hidden="true">_</div>
          <div><small>{t("В РАЗРАБОТКЕ")}</small><h3>LINUX</h3><p>{t("Пакеты для основных Linux-дистрибутивов появятся позже.")}</p></div>
          <span>{t("СКОРО")}</span>
        </article>
      </div>
      <aside className="download-intro" aria-label={t("Информация о выпуске")}>
        <div>
          <h2>Nexus Launcher {release.version}</h2>
          <p><strong>{t("0.9.24 — первая версия Nexus Launcher с полноценным механизмом автоматических обновлений.")}</strong></p>
          <p>{t(release.migration)}</p>
          <p>{t("Windows 10/11, 64-bit · Java 21 для игровых сборок · дата релиза: 5 сентября 2026.")}</p>
          <h3>{t("Новое")}</h3>
          <ul>
            <li>{t("автоматическое обновление лаунчера начиная с версии 0.9.24;")}</li>
            <li>{t("выбор установленной Java и папки для игровых сборок;")}</li>
            <li>{t("улучшенная установка и импорт CurseForge-сборок.")}</li>
          </ul>
          <h3>{t("Улучшения")}</h3>
          <ul>
            <li>{t("более надёжное восстановление после неудачного обновления;")}</li>
            <li>{t("стабильнее установка поверх старой версии и сетевые операции;")}</li>
            <li>{t("улучшена работа с файлами и директориями Windows.")}</li>
          </ul>
          <h3>{t("Безопасность")}</h3>
          <ul>
            <li>{t("усилена проверка обновлений и загружаемых файлов;")}</li>
            <li>{t("добавлена защита от старых или подменённых обновлений;")}</li>
            <li>{t("усилена защита входа и привязки устройств.")}</li>
          </ul>
          <details><summary>SHA-256 NexusLauncher.exe</summary><code style={{overflowWrap:"anywhere"}}>{release.sha256}</code></details>
        </div>
      </aside>
    </section>

    <section className="download-steps">
      <div><b>01</b><p>{t("Windows: распакуйте ZIP и запустите EXE. macOS: откройте DMG либо распакуйте ZIP и перенесите приложение в Applications.")}</p></div>
      <div><b>02</b><p>{t("Войдите в аккаунт, созданный на сайте")}</p></div>
      <div><b>03</b><p>{t("Выберите мир — остальное лаунчер сделает сам")}</p></div>
      <Link href="/login">{t("СОЗДАТЬ АККАУНТ →")}</Link>
    </section>
    <FluxFooter />
  </main>;
}

