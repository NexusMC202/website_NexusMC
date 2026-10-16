
import {serverTranslator} from '../i18n/server';
import { FluxFooter, SiteHeader } from "../components";

const places = [
  ["01 / ЗИМНИЙ ПОСЁЛОК", "Северный Доминион", "city-winter.jpg"],
  ["02 / ПОРТОВЫЙ ГОРОД", "Лунная гавань", "city-harbor.png"],
  ["03 / ТОРГОВЫЙ КВАРТАЛ", "Дождевой переулок", "city-rain.png"],
  ["04 / СТАРЫЙ ГОРОД", "Красные крыши", "city-roofs.jpg"],
  ["05 / СТАНЦИЯ", "Лесной рубеж", "city-station.png"],
  ["06 / СТОЛИЦА", "Осенний совет", "city-mansion-hd.png"],
];

export default async function NationsPage() {
 const t = await serverTranslator();

  return <main className="nations-page">
    <section className="nation-hero city"><SiteHeader />
      <div className="nation-number">02</div>
      <div className="nation-copy"><p>{t("NATIONS / CITIES / CLANS")}</p><h1>{t("ГОРОДА")}<br /><i>NEXUS</i></h1><p>{t("Здесь появятся настоящие государства, поселения и кланы игроков второго сезона.")}</p><button>{t("ОСНОВАТЬ СВОЙ ГОРОД ↗")}</button></div>
    </section>
    <section className="nation-catalog">
      <header><p>{t("VISUAL CONCEPT ARCHIVE")}</p><h2>{t("АРХИТЕКТУРА")}<br /><span className="editorial-word">{t("мира")}</span></h2><span>{t("6 визуальных направлений")}</span></header>
      <div className="legal-note"><b>{t("ВАЖНО")}</b><p>{t("Эти изображения используются только как визуальные референсы. На них не показаны настоящие города сервера NexusMC. Изображения не принадлежат NexusMC или ForceCore Production, и проект не заявляет авторских прав на них.")}</p></div>
      <div className="city-grid">{places.map(([meta,title,img])=><article key={title} style={{backgroundImage:`linear-gradient(0deg,rgba(5,8,8,.92),transparent 70%),url('/${img}')`}}><span>{t(meta)}</span><h3>{title}</h3><small>{t("КОНЦЕПТ · НЕ ИГРОВОЙ ГОРОД")}</small></article>)}</div>
    </section><FluxFooter />
  </main>;
}
