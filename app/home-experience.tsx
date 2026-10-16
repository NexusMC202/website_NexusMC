"use client";
import {useI18n} from './i18n/provider';

import Link from 'next/link';
import { FormEvent, PointerEvent, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { SiteHeader } from './components';
import { SpatialMotion } from './platform/spatial-motion';
import { PortalLens } from './platform/portal-lens';

const categories = ['Servers','Projects','Games','Modpacks','Creators','Users'] as const;
const panoramas=['/media/nexus-hero.webp','/media/world-city.webp','/media/world-valley-hd.webp','/media/world-cave.webp','/media/nexus-night-hd.webp'];
const destinations = [
  { title:'GEARMORPH', kind:'Server', detail:'Tech & Magic · NeoForge · технические работы', href:'/world', image:'/media/launcher-gearmorph.webp', tags:['servers','gearmorph','мир'] },
  { title:'ARCHVALE', kind:'Server', detail:'Building · Fabric · готовится', href:'/discover', image:'/media/launcher-archvale.webp', tags:['servers','archvale','мир'] },
  { title:'PINEWOOD', kind:'Server', detail:'Vanilla+ · Fabric · готовится', href:'/discover', image:'/media/launcher-pinewood.webp', tags:['servers','pinewood','мир'] },
  { title:'Creator Studio', kind:'Creator', detail:'Проекты, Studio и Academy', href:'/creator', image:'/media/world-city.webp', tags:['creator','projects','studio','academy'] },
  { title:'NEXUS Launcher', kind:'Game', detail:'Установка миров и сборок', href:'/download', image:'/media/nexus-night-hd.webp', tags:['games','modpacks','launcher','лаунчер'] },
] as const;
const worlds = [
  {name:'GEARMORPH',code:'01',image:'/media/launcher-gearmorph.webp',state:'Технические работы',href:'/world'},
  {name:'ARCHVALE',code:'02',image:'/media/launcher-archvale.webp',state:'Готовится',href:'/discover'},
  {name:'PINEWOOD',code:'03',image:'/media/launcher-pinewood.webp',state:'Готовится',href:'/discover'},
  {name:'ELDERFALL',code:'04',image:'/media/launcher-elderfall.webp',state:'В разработке',href:'/discover'},
  {name:'IRONVEIL',code:'05',image:'/media/launcher-ironveil.webp',state:'В разработке',href:'/discover'},
] as const;

export function NexusHomeExperience() {
 const {locale,t} = useI18n();

  const [scene,setScene]=useState(0);
  const composing=useRef(false);
  const [query,setQuery]=useState(''); const [focused,setFocused]=useState(false); const [active,setActive]=useState(0); const search=useRef<HTMLInputElement>(null);
  const results=useMemo(()=>{const q=query.trim().toLocaleLowerCase(locale);const category=q==='creators'?'creator':q;return q?destinations.filter(item=>`${item.title} ${t(item.kind)} ${t(item.detail)} ${item.kind} ${item.detail} ${item.tags.join(' ')}`.toLocaleLowerCase(locale).includes(category)):destinations.slice(0,3)},[query,t,locale]);
  useEffect(()=>{const onKey=(event:KeyboardEvent)=>{if(event.isComposing)return;const target=event.target as HTMLElement;const editing=target.matches('input,textarea,[contenteditable="true"]');if(event.key==='/'&&!editing){event.preventDefault();search.current?.focus()}if(focused&&event.key==='Escape'){setFocused(false);search.current?.blur()}if(focused&&target===search.current&&results.length&&['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();setActive(value=>event.key==='ArrowDown'?(value+1)%results.length:(value-1+results.length)%results.length)}};document.addEventListener('keydown',onKey);return()=>document.removeEventListener('keydown',onKey)},[focused,results]);
  function move(event:PointerEvent<HTMLElement>){if(event.pointerType==='touch')return;const rect=event.currentTarget.getBoundingClientRect();event.currentTarget.style.setProperty('--mx',`${((event.clientX-rect.left)/rect.width-.5).toFixed(3)}`);event.currentTarget.style.setProperty('--my',`${((event.clientY-rect.top)/rect.height-.5).toFixed(3)}`)}
  function submit(event:FormEvent){event.preventDefault();if(!composing.current&&results[active])location.assign(results[active].href)}
  return <main className="nx-home" id="nx-content">
    <section className={`nx-portal ${focused?'is-searching':''}`} onPointerMove={move} onPointerLeave={event=>{event.currentTarget.style.setProperty('--mx','0');event.currentTarget.style.setProperty('--my','0')}}>
      <SpatialMotion/><SiteHeader/>{worlds.map((world,index)=><div key={world.name} className={`nx-scene ${scene===index?'is-current':''}`} style={{backgroundImage:`url(${panoramas[index]})`}} aria-hidden="true"/>)}<div className="nx-scene-shade" aria-hidden="true"/><div className="nx-aperture" aria-hidden="true"><i/><i/><i/><i/></div>
      <PortalLens src={panoramas[scene]}/><div className="nx-portal-index" aria-hidden="true"><span>◇</span><i/><small>{t("EXPLORE YOUR WORLD")}</small></div>
      <div className="nx-portal-core"><p className="nx-portal-kicker">{t("PLAY. CREATE. BELONG.")}</p><h1 aria-label="NEXUS">NE<span>X</span>US</h1><p className="nx-question">{t("Что будем искать сегодня?")}</p>
        <form noValidate className="nx-gateway-search" onSubmit={submit} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setFocused(false)}} role="search"><label htmlFor="nexus-search">{t("Поиск в NEXUS")}</label><div className="nx-gateway-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m16 16 5 5"/></svg><input ref={search} id="nexus-search" role="combobox" aria-autocomplete="list" onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}} value={query} onChange={event=>{setQuery(event.target.value);setActive(0);setFocused(true)}} onClick={()=>setFocused(true)} onFocus={()=>setFocused(true)}  placeholder={t("Миры, проекты, сборки, авторы…")} autoComplete="off" aria-controls="nexus-results" aria-expanded={focused} aria-activedescendant={focused&&results[active]?`nexus-result-${active}`:undefined}/>{query?<button type="button" onClick={()=>{setQuery('');search.current?.focus()}} aria-label={t("Очистить поиск")}>×</button>:<kbd>/</kbd>}</div>
          <div id="nexus-results" className="nx-gateway-results" role="listbox" aria-label={t("Результаты поиска")}>{results.map((item,index)=><Link id={`nexus-result-${index}`} role="option" aria-selected={active===index} className={active===index?'is-active':''} href={item.href} key={item.title} onMouseEnter={()=>setActive(index)}><span className="nx-result-image" style={{backgroundImage:`url(${item.image})`}}/><span><small>{t(item.kind)}</small><strong>{item.title}</strong><em>{t(item.detail)}</em></span><b aria-hidden="true">↗</b></Link>)}{results.length===0&&<p role="status">{t("Ничего не найдено. Попробуйте название мира или «лаунчер».")}</p>}</div>
        </form><div className="nx-gateway-categories" aria-label={t("Категории поиска")}>{categories.map(category=><button type="button" key={category} onClick={()=>{setQuery(category);search.current?.focus()}}>{category}</button>)}</div>
      </div><div className="nx-portal-status"><span>{t("ВЫБЕРИ СВОЙ МИР")}</span><span>{t("SCROLL TO ENTER")} <b>↓</b></span></div>
    </section>
    <div className="nx-scene-selector" aria-label={t("Панорама мира")}>{worlds.map((world,index)=><button type="button" key={world.name} aria-pressed={scene===index} onClick={()=>setScene(index)}><span>{world.code}</span>{world.name}<i/></button>)}</div>
    <section className="nx-world-transmission" id="launcher-worlds" aria-labelledby="worlds-title"><header data-reveal><div><small>{t("МИРЫ NEXUS / 05")}</small><h2 id="worlds-title">{t("Пять миров.")}<br/><span>{t("Одна точка входа.")}</span></h2></div><p>{t("Каждый мир живёт по своим правилам. Лаунчер подготовит версию, загрузчик и файлы — тебе останется выбрать направление.")}</p></header><div className="nx-world-reel">{worlds.map((world,index)=><Link href={world.href} className="nx-world-frame" data-reveal key={world.name} style={{'--world-index':index} as CSSProperties}><div className="nx-world-media" style={{backgroundImage:`url(${world.image})`}}/><div className="nx-world-no">{world.code}</div><div className="nx-world-copy"><small>{t(world.state)}</small><h3>{world.name}</h3><span>{t("Исследовать мир ↗")}</span></div></Link>)}</div></section>
    <section className="nx-identity-bridge" data-reveal><div className="nx-bridge-visual" aria-hidden="true"><div/><span>N</span><i/></div><div className="nx-bridge-copy"><small>{t("NEXUS IDENTITY")}</small><h2>{t("Твои миры.")}<br/>{t("Твой профиль.")}<br/><em>{t("Один NEXUS.")}</em></h2><p>{t("Сохрани свой игровой облик, открывай миры и создавай собственные проекты с единым аккаунтом NEXUS.")}</p><div><Link href="/login">{t("Создать аккаунт ↗")}</Link><Link href="/download">{t("Скачать лаунчер ↓")}</Link></div></div></section>
    <footer className="nx-home-footer"><strong>NEXUS</strong><span>ForceCore Production · 2026</span><div><a href="https://discord.gg/7f2XJXGCwA">DISCORD ↗</a><a href="https://t.me/+UtquhK9n3kdjZGMy">TELEGRAM ↗</a></div></footer>
  </main>
}
