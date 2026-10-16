import {translatedMetadata} from '../i18n/server';

import {serverTranslator} from '../i18n/server';
import Link from 'next/link';
import {ExperienceFrame,SectionTitle,VisualCover} from '../platform/visual-primitives';
const pageMetadata = { title: 'Discover', description: 'Миры и доступные разделы NEXUS.' };
export async function generateMetadata(){return translatedMetadata(pageMetadata)}
export default async function Discover() {
 const t = await serverTranslator();

  return <ExperienceFrame section="discover"><SectionTitle label={t("DISCOVER / МИРЫ NEXUS")} title={t("Куда отправимся?")}><Link className="nx-text-link" href="/#launcher-worlds">{t("Все миры ↗")}</Link></SectionTitle>
  <div className="nx-discovery-grid"><VisualCover feature href="/world" image="/media/world-city.webp" label={t("В ФОКУСЕ / TECH & MAGIC")} title="GEARMORPH" detail={t("Механизмы, магия и экспедиции. Сервер на технических работах.")}/><div className="nx-discovery-side"><VisualCover href="/world" image="/media/world-valley-hd.webp" label={t("АТЛАС")} title={t("Открой новые места")} detail={t("Исследуй ландшафты и города NEXUS.")}/><VisualCover href="/creator" image="/media/world-city.webp" label={t("CREATOR")} title={t("Мир начинается с идеи")} detail={t("Studio, Academy и инструменты автора.")}/></div></div>
  <section className="nx-directory-section"><header><h2>{t("Выбери направление")}</h2><span>{t("СЕРВЕРЫ / СБОРКИ / ИНСТРУМЕНТЫ")}</span></header><div className="nx-cover-rail"><VisualCover href="/#launcher-worlds" image="/media/world-valley-hd.webp" label={t("VANILLA+ / ГОТОВИТСЯ")} title="PINEWOOD" detail={t("Природа, путешествия и спокойное выживание.")}/><VisualCover href="/projects" image="/media/world-city.webp" label={t("BUILDING / ГОТОВИТСЯ")} title="ARCHVALE" detail={t("Архитектура и совместное творчество.")}/><VisualCover href="/download" image="/media/world-valley-hd.webp" label="NEXUS LAUNCHER" title={t("Точка входа")} detail={t("Версии, загрузчики и сборки в одном месте.")}/></div></section><p className="nx-data-note">{t("Каталог показывает доступные направления NEXUS. Рейтинги, тренды и даты обновлений появятся вместе с публичными данными.")}</p></ExperienceFrame>;
}

