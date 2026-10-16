"use client";
import {useI18n,LocalizedText} from '../i18n/provider';


import { useState } from "react";
import { SiteHeader } from "../components";

const worlds = [
  {
    number: "01",
    eyebrow: "SKY ROUTES / AIR REGION",
    script: "Небо",
    title: <><LocalizedText text="ВОЗДУШНЫЕ"/><br /><LocalizedText text="МАРШРУТЫ"/></>,
    cardTitle: "Небо и корабли",
    image: "/world-sky.png",
    description: "Парящие корабли, открытое небо и маршруты над облаками.",
    coordinates: ["72° 10′ N", "18° 04′ E"],
  },
  {
    number: "02",
    eyebrow: "WORLD ATLAS / MOUNTAIN REGION",
    script: "Высота",
    title: <><LocalizedText text="ГОРЫ И"/><br /><LocalizedText text="ПЕЙЗАЖИ"/></>,
    cardTitle: "Горы и пейзажи",
    image: "/world-lighthouse-hd.png",
    description: "Горные хребты, холодные берега и маяки на краю известного мира.",
    coordinates: ["64° 31′ N", "29° 42′ E"],
  },
  {
    number: "03",
    eyebrow: "CIVILIZATION / LIVING REGION",
    script: "Жизнь",
    title: <><LocalizedText text="ГОРОДА И"/><br /><LocalizedText text="ЖИЗНЬ"/></>,
    cardTitle: "Города и жизнь",
    image: "/world-city.jpg",
    description: "Площади, архитектура и государства, которые создают сами игроки.",
    coordinates: ["55° 45′ N", "37° 37′ E"],
  },
  {
    number: "04",
    eyebrow: "UNDERGROUND / CAVE REGION",
    script: "Глубина",
    title: <><LocalizedText text="ПЕЩЕРЫ И"/><br /><LocalizedText text="ШАХТЫ"/></>,
    cardTitle: "Пещеры и шахты",
    image: "/world-cave.jpg",
    description: "Живые пещеры, древние шахты и ресурсы под поверхностью Nexus.",
    coordinates: ["−128 M", "SECTOR 04"],
  },
  {
    number: "05",
    eyebrow: "ABYSS / SCULK REGION",
    script: "Бездна",
    title: <><LocalizedText text="СКАЛК И"/><br /><LocalizedText text="БЕЗДНА"/></>,
    cardTitle: "Бездна и скалк",
    image: "/world-sculk.jpg",
    description: "Тёмные скалк-биомы, древние руины и опасности, которые слышат каждый шаг.",
    coordinates: ["DEPTH 05", "SIGNAL LOST"],
  },
];

export function WorldExplorer() {
 const {t} = useI18n();

  const [active, setActive] = useState(0);
  const world = worlds[active];

  return <>
    <section className="atlas-hero atlas-interactive" style={{ backgroundImage: `url('${world.image}')` }}>
      <SiteHeader />
      <div className="atlas-copy" key={`copy-${active}`}>
        <p>{t(world.eyebrow)}</p>
        <span className="world-script">{t(world.script)}</span>
        <h1>{world.title}</h1>
        <div><span>{world.coordinates[0]}</span><span>{world.coordinates[1]}</span></div>
      </div>
      <nav className="atlas-index" aria-label={t("Категории мира")}>
        {worlds.map((item, index) =>
          <button
            key={item.number}
            type="button"
            className={index === active ? "active" : ""}
            aria-label={t("Открыть категорию {category}",{category:t(item.cardTitle)})}
            aria-pressed={index === active}
            onClick={() => setActive(index)}
          >{item.number}</button>
        )}
      </nav>
      <p className="atlas-description" key={`description-${active}`}>{t(world.description)}</p>
    </section>

    <section className="atlas-body">
      <header><p>{t("НАЙДИ СВОЁ МЕСТО")}</p><h2>{t("ЛАНДШАФТЫ")}<br />NEXUS</h2><span>{t("Выбери категорию →")}</span></header>
      <div className="region-row region-categories">
        {worlds.map((item, index) =>
          <button
            type="button"
            key={item.number}
            className={index === active ? "active" : ""}
            onClick={() => {
              setActive(index);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{ backgroundImage: `url('${item.image}')` }}
          >
            <span>{item.number}</span>
            <h3>{t(item.cardTitle)}</h3>
            <small>{index === active ? t("ОТКРЫТО") : t("ИССЛЕДОВАТЬ")} ↗</small>
          </button>
        )}
      </div>
      <div className="world-statement"><h2>{t("МИР НЕ ДЕКОРАЦИЯ.")}<br /><i>{t("ОН — УЧАСТНИК ИСТОРИИ.")}</i></h2><p>{t("Каждый регион создаёт собственные маршруты, ресурсы, опасности и причины для войны.")}</p></div>
    </section>
  </>;
}
