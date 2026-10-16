"use client";
import {useI18n} from '../../i18n/provider';

import { FormEvent,useEffect,useState } from "react";
import { SiteHeader } from "../../components";
type Product={id:string;display_name:string;category:string;price_minor:number;currency:string;status:string;rarity:string};
export default function AdminStore(){
 const {t,message:messageText} = useI18n();

 const [products,setProducts]=useState<Product[]>([]),[message,setMessage]=useState("");
 const load=()=>fetch("/api/admin/store/products").then(async r=>{const d=await r.json() as {error?:string;products?:Product[]};if(!r.ok)throw new Error(d.error);setProducts(d.products||[])}).catch(e=>setMessage(e.message));
 useEffect(()=>{void load()},[]);
 async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,f=new FormData(form),body=Object.fromEntries(f);body.priceMinor=String(Number(body.price)*100);const r=await fetch("/api/admin/store/products",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});const d=await r.json() as {error?:string};setMessage(r.ok?"Товар создан":d.error||"Ошибка");if(r.ok){form.reset();void load()}}
 return <main className="donate-page"><SiteHeader/><section className="account-store-page"><p>{t("ADMIN / DONATION STORE")}</p><h1>{t("УПРАВЛЕНИЕ МАГАЗИНОМ")}</h1><form className="admin-product-form" onSubmit={create}><input name="id" placeholder="product_id" required/><input name="displayName" placeholder={t("Название")} required/><input name="type" placeholder="PROFILE_BACKGROUND" required/><input name="entitlementKey" placeholder="Entitlement key" required/><input name="category" placeholder="Profile Backgrounds" required/><input name="price" type="number" min="0" step="1" placeholder={t("Цена KGS")} required/><select name="rarity"><option>{t("COMMON")}</option><option>{t("RARE")}</option><option>{t("EPIC")}</option><option>{t("LEGENDARY")}</option><option>{t("SEASONAL")}</option></select><textarea name="description" placeholder={t("Описание")}/><button>{t("СОЗДАТЬ ТОВАР")}</button></form>{message&&<p className="store-message">{messageText(message)}</p>}<article><h2>{t("ТОВАРЫ")}</h2>{products.map(p=><div className="order-row" key={p.id}><b>{p.display_name}</b><span>{p.category}</span><strong>{p.status}</strong><small>{p.price_minor/100} {p.currency} · {p.rarity}</small></div>)}</article></section></main>
}
