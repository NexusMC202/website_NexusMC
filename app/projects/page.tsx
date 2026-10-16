import {translatedMetadata} from '../i18n/server';

import {serverTranslator} from '../i18n/server';
import Link from 'next/link';
import {ExperienceFrame,SectionTitle,VisualCover} from '../platform/visual-primitives';
const pageMetadata = { title: 'Projects' };
export async function generateMetadata(){return translatedMetadata(pageMetadata)}
export default async function Projects() {
 const t = await serverTranslator();

  return <ExperienceFrame section="projects"><SectionTitle label={t("PROJECTS / ЭКОСИСТЕМА")} title={t("Миры с характером.")}><Link className="nx-text-link" href="/creator">{t("Инструменты автора ↗")}</Link></SectionTitle><div className="nx-project-grid"><VisualCover feature href="/world" image="/media/world-city.webp" label="GEARMORPH / TECH & MAGIC" title={t("Инженерия встречает магию")} detail={t("Главный технологический мир NEXUS. Технические работы.")}/><VisualCover href="/#launcher-worlds" image="/media/world-city.webp" label="ARCHVALE / BUILDING" title={t("Строй свою историю")} detail={t("Архитектура и совместные проекты. Готовится.")}/><VisualCover href="/#launcher-worlds" image="/media/world-valley-hd.webp" label="PINEWOOD / VANILLA+" title={t("Ближе к природе")} detail={t("Исследования и спокойное выживание. Готовится.")}/></div><section className="nx-project-invitation" data-reveal><div><span className="nx-eyebrow">{t("ТВОЙ СЛЕДУЮЩИЙ ПРОЕКТ")}</span><h2>{t("Начни с собственной идеи.")}</h2><p>{t("Открой Studio или отправь заявку автора.")}</p></div><Link className="nx-text-link" href="/stories/apply">{t("Представить свою работу ↗")}</Link><Link className="nx-text-link" href="/profile">{t("Мой профиль ↗")}</Link></section><p className="nx-data-note">{t("Показаны направления NEXUS. Публичный каталог пользовательских работ пока не подключён; закрытые проекты и заявки здесь не отображаются.")}</p></ExperienceFrame>;
}

