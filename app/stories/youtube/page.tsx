
import {serverTranslator} from '../../i18n/server';
import Link from "next/link";
import { FluxFooter, SiteHeader } from "../../components";

const reels = [
  ["12:48", "Первый день экспедиции", "nexus-valley.png"],
  ["08:21", "Как основать государство", "city-capital.jpg"],
  ["16:04", "По тропам нового мира", "nexus-path.png"],
  ["05:39", "Архитектура будущего", "city-harbor.png"],
];

async function ReelSet({ duplicate = false }: { duplicate?: boolean }) {
 const t = await serverTranslator();

  return <div className="reel-set" aria-hidden={duplicate || undefined}>
    {reels.map(([time,title,image],i)=><article key={`${duplicate ? "copy" : "original"}-${title}-${i}`} style={{backgroundImage:`linear-gradient(0deg,#080b0bec,transparent 75%),url('/${image}')`}}><span className="youtube-badge">▶ YOUTUBE</span><b>{time}</b><h3>{t(title)}</h3><small>{t("ПРИМЕР КОНТЕНТА")}</small></article>)}
  </div>;
}

export default async function YouTubePage(){
 const t = await serverTranslator();
return <main className="media-page youtube-page"><SiteHeader/>
  <section className="media-hero"><p>{t("CREATOR SIGNAL / YOUTUBE")}</p><h1>{t("СМОТРИ")}<br /><i>NEXUS</i></h1><p>{t("Ролики игроков, обзоры открытий, войны государств и истории экспедиций.")}</p></section>
  <section className="youtube-showcase"><header><div><span>{t("COMMUNITY PLAYLIST")}</span><h2>{t("ЖИВАЯ ЛЕНТА")}<br />{t("МИРА NEXUS")}</h2></div><p>{t("Демонстрационные карточки. Настоящие видео появятся после подключения каналов игроков.")}</p></header>
    <div className="reel-window"><div className="reel-track"><ReelSet /><ReelSet duplicate /></div></div>
    <Link className="youtube-cta" href="/stories/apply">{t("ДОБАВИТЬ YOUTUBE-КАНАЛ")} <span>↗</span></Link>
  </section><FluxFooter/></main>}
