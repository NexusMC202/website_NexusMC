
import {serverTranslator} from '../i18n/server';
import Link from 'next/link';
import Image from 'next/image';

import { SpatialMotion } from './spatial-motion';
import type { ReactNode } from 'react';

export async function ExperienceFrame({children,section}:{children:ReactNode;section:string}){
 const t = await serverTranslator();

  return <main className={`nx-experience nx-${section}`}><SpatialMotion/><div id="nx-content" tabIndex={-1}>{children}</div><footer className="nx-experience-footer"><Link href="/">◇ NEXUS</Link><span>ForceCore Production</span><Link href="/download">{t("Скачать лаунчер ↗")}</Link></footer></main>;
}
export async function VisualCover({href,image,label,title,detail,feature=false}:{href:string;image:string;label:string;title:string;detail:string;feature?:boolean}){
 const t = await serverTranslator();

  return <Link href={href} className={`nx-cover ${feature?'nx-cover-feature':''}`} data-reveal><Image unoptimized src={image} alt="" loading={feature?'eager':'lazy'} width={1672} height={939}/><div className="nx-cover-copy"><span className="nx-eyebrow">{t(label)}</span><h2>{t(title)}</h2><p>{t(detail)}</p><span className="nx-cover-action">{t("Исследовать")} <b aria-hidden="true">↗</b></span></div></Link>;
}
export async function SectionTitle({label,title,children}:{label:string;title:string;children?:ReactNode}){
 const t = await serverTranslator();

  return <header className="nx-section-title" data-reveal><div><span className="nx-eyebrow">{t(label)}</span><h1>{t(title)}</h1></div>{children}</header>;
}

