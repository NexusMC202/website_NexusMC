import {translatedMetadata} from '../i18n/server';

import {serverTranslator} from '../i18n/server';
import Link from 'next/link';
import Image from 'next/image';
import {ExperienceFrame,SectionTitle,VisualCover} from '../platform/visual-primitives';
const pageMetadata = { title: 'Creator' };
export async function generateMetadata(){return translatedMetadata(pageMetadata)}
export default async function Creator() {
 const t = await serverTranslator();

  return <ExperienceFrame section="creator"><SectionTitle label={t("CREATOR / ТВОРЧЕСКОЕ ПРОСТРАНСТВО")} title={t("Создай свой мир.")}><Link className="nx-text-link" href="/stories/apply">{t("Стать автором ↗")}</Link></SectionTitle><section className="nx-studio-preview" data-reveal aria-label={t("Визуальное знакомство со Studio")}><div className="nx-studio-sidebar"><strong>STUDIO</strong><span>{t("Рабочее пространство")}</span><span>{t("Проекты")}</span><span>{t("Материалы")}</span><span>{t("Обучение")}</span><Link href="/download">{t("Открыть в лаунчере ↗")}</Link></div><div className="nx-studio-canvas"><Image unoptimized src="/media/world-city.webp" alt="" width={1672} height={939}/><span className="nx-studio-caption">{t("ПРЕВЬЮ / DESKTOP STUDIO")}</span><div className="nx-studio-axis" aria-hidden="true"/><div><span className="nx-eyebrow">{t("ОТ ИДЕИ ДО МИРА")}</span><h2>{t("Твоё пространство.")}<br/>{t("Твои правила.")}</h2><p>{t("Инструменты Studio доступны в настольном NEXUS.")}</p></div></div></section><section className="nx-directory-section"><header><h2>{t("Следующий шаг")}</h2><span>{t("УЧИСЬ / СОЗДАВАЙ / ДЕЛИСЬ")}</span></header><div className="nx-cover-rail"><VisualCover href="/download" image="/media/world-valley-hd.webp" label={t("ACADEMY / В ЛАУНЧЕРЕ")} title={t("Начни с основ")} detail={t("Учебные проекты в настольной Academy.")}/><VisualCover href="/projects" image="/media/world-valley-hd.webp" label={t("ПРОЕКТЫ")} title={t("От идеи к созданию")} detail={t("Направления и проекты экосистемы.")}/><VisualCover href="/stories/apply" image="/media/city-roofs.webp" label={t("АВТОРАМ")} title={t("Расскажи свою историю")} detail={t("Подай заявку и познакомь нас со своей работой.")}/></div></section><p className="nx-data-note">{t("Это визуальное знакомство с рабочим пространством. Веб-редактор пока недоступен; Studio и Academy открываются в лаунчере.")}</p></ExperienceFrame>;
}

