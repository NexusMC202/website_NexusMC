"use client";
import {useI18n} from '../../i18n/provider';

import { useEffect, useState } from "react";
import { SiteHeader } from "../../components";

type Build = {build_id:string;mode:"OPEN"|"MAINTENANCE"|"CLOSED";message:string;updated_at:number};
const names:Record<string,string>={main:"GEARMORPH • NeoForge",building:"ARCHVALE • Fabric",pinewood:"PINEWOOD • Vanilla+",elderfall:"ELDERFALL • RPG"};
const labels={OPEN:"Открыта для всех",MAINTENANCE:"Техработы — только администрация",CLOSED:"Закрыта — только администрация"};

export default function LauncherBuildAdmin(){
 const {t,message:messageText} = useI18n();

  const [builds,setBuilds]=useState<Build[]>([]),[notice,setNotice]=useState("Загрузка…");
  const load=async()=>{const r=await fetch("/api/admin/launcher-builds",{cache:"no-store"});const d=await r.json() as {builds?:Build[];error?:string};if(!r.ok)throw new Error(d.error||"Ошибка");setBuilds(d.builds||[]);setNotice("")};
  useEffect(()=>{Promise.resolve().then(load).catch(e=>setNotice(String(e.message)))},[]);
  async function save(build:Build){setNotice("Сохраняю…");const r=await fetch("/api/admin/launcher-builds",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({buildId:build.build_id,mode:build.mode,message:build.message})});const d=await r.json() as {builds?:Build[];error?:string};if(!r.ok){setNotice(d.error||"Ошибка");return}setBuilds(d.builds||[]);setNotice("Состояние опубликовано в лаунчере.")}
  return <main className="donate-page"><SiteHeader/><style>{`.launcher-access-note{padding:18px 20px;border-left:2px solid #20d6ff;background:#20d6ff0b;color:#9eb0c8;line-height:1.7}.launcher-access-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:28px}.launcher-access-grid article{display:grid;gap:15px;padding:26px;border:1px solid #293950;background:#09111e}.launcher-access-grid article small{color:#20d6ff;font:700 8px Unbounded;letter-spacing:.15em}.launcher-access-grid article h2{font:600 19px Unbounded}.launcher-access-grid select,.launcher-access-grid textarea,.launcher-access-grid button{width:100%;padding:14px;border:1px solid #3a4c66;background:#07101b;color:#fff}.launcher-access-grid textarea{min-height:90px;resize:vertical}.launcher-access-grid button{background:linear-gradient(90deg,#079dbd,#4b54ed,#7c3cff);font-weight:800;cursor:pointer}@media(max-width:760px){.launcher-access-grid{grid-template-columns:1fr}}`}</style><section className="account-store-page launcher-access-admin"><p>{t("ADMIN / LAUNCHER ACCESS")}</p><h1>{t("ДОСТУП К СБОРКАМ")}</h1><div className="launcher-access-note">{t("Режим «Техработы» блокирует запуск для обычных игроков. Владельцы и технические администраторы с правом администратора сохраняют доступ.")}</div>{notice&&<p className="store-message">{messageText(notice)}</p>}<div className="launcher-access-grid">{builds.map((build,index)=><article key={build.build_id}><small>0{index+1} / {build.build_id}</small><h2>{names[build.build_id]||build.build_id}</h2><select value={build.mode} onChange={e=>setBuilds(items=>items.map(item=>item.build_id===build.build_id?{...item,mode:e.target.value as Build["mode"]}:item))}>{Object.entries(labels).map(([value,label])=><option value={value} key={value}>{t(label)}</option>)}</select><textarea value={build.message} maxLength={240} placeholder={t("Сообщение игрокам")} onChange={e=>setBuilds(items=>items.map(item=>item.build_id===build.build_id?{...item,message:e.target.value}:item))}/><button onClick={()=>void save(build)}>{t("СОХРАНИТЬ И ОПУБЛИКОВАТЬ")}</button></article>)}</div></section></main>
}
