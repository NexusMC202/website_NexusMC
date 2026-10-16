
import {serverTranslator} from '../../i18n/server';
import Link from "next/link";
import { FluxFooter, SiteHeader } from "../../components";

export default async function TwitchPage(){
 const t = await serverTranslator();
return <main className="media-page twitch-page"><SiteHeader/>
  <section className="twitch-hero"><div><p>{t("LIVE MONITOR / TWITCH")}</p><h1>{t("ПРЯМОЙ")}<br />{t("ЭФИР")}</h1><span className="offline-dot">{t("OFFLINE")}</span></div><aside><b>0</b><span>{t("ЗРИТЕЛЕЙ")}<br />{t("СЕЙЧАС")}</span></aside></section>
  <section className="creator-feature">
    <div className="creator-portrait" aria-label={t("Зона портрета креатора")}><span>СИЯ</span><i>{t("CREATOR / 01")}</i></div>
    <div className="creator-message"><span>{t("FEATURED CREATOR")}</span><h2>{t("ВСЕМ ПРИВЕТ!")}<br />{t("Я")} <i>СИЯ.</i></h2><p>{t("Провожу прямые эфиры по Nexus, делюсь живым контентом, атмосферой и событиями мира проекта.")}</p><div className="creator-platforms"><a href="https://twitch.tv/" target="_blank" rel="noreferrer">TWITCH ↗</a><a href="https://youtube.com/" target="_blank" rel="noreferrer">YOUTUBE ↗</a><a href="https://kick.com/" target="_blank" rel="noreferrer">KICK ↗</a></div></div>
    <div className="signal-lines" aria-hidden="true"><i/><i/><i/></div>
  </section>
  <section className="stream-grid"><article><span>{t("STREAMER / STATUS")}</span><h2>{t("Ожидаем первый эфир")}</h2><p>{t("Когда подключённый автор начнёт трансляцию, карточка автоматически покажет статус LIVE и число зрителей.")}</p></article><div><p>{t("Для настоящего live‑статуса потребуется подключить официальный Twitch API.")}</p><Link href="/stories/apply">{t("ПОДКЛЮЧИТЬ КАНАЛ ↗")}</Link></div></section><FluxFooter/></main>}
