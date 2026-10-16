
import {serverTranslator} from '../../i18n/server';
import Link from "next/link";
import { FluxFooter, SiteHeader } from "../../components";
export default async function VideosPage(){
 const t = await serverTranslator();
return <main className="media-page videos-page"><SiteHeader light/><section className="video-head"><p>{t("NEXUS VIDEO ARCHIVE")}</p><h1>{t("АРХИВ")}<br /><i>{t("ИСТОРИЙ")}</i></h1></section><section className="film-strip"><article><span>00:00</span><h2>{t("Архив ждёт первую запись")}</h2><p>{t("Короткие фильмы, трейлеры государств и важные моменты сезона появятся здесь.")}</p></article><article className="film-placeholder">{t("NO SIGNAL")}</article><article className="film-placeholder">{t("NO SIGNAL")}</article></section><Link className="archive-apply" href="/stories/apply">{t("ПРЕДЛОЖИТЬ ВИДЕО ↗")}</Link><FluxFooter/></main>}
