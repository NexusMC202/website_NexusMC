'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {motionDuration} from '../design/motion';
import {reducedMotionRequested} from './motion-preference';
const routes=new Set(['/','/discover','/community','/creator','/projects','/download','/profile']);
export function NexusPageTransition({children}:{children:ReactNode}){
 const pathname=usePathname(),router=useRouter(),[phase,setPhase]=useState('enter');
 const pending=useRef(false),timers=useRef<ReturnType<typeof setTimeout>[]>([]);
 useEffect(()=>{const timer=setTimeout(()=>{pending.current=false;setPhase('enter');timers.current.push(setTimeout(()=>setPhase('idle'),motionDuration('route-enter')+motionDuration('route-stagger')))},0);return()=>clearTimeout(timer)},[pathname]);
 useEffect(()=>{
  if(process.env.NODE_ENV!=='production'&&new URLSearchParams(location.search).get('motion')==='reduce')document.documentElement.dataset.nxMotion='reduce';

  function navigate(event:MouseEvent){
   if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||reducedMotionRequested())return;
   const link=(event.target as Element).closest<HTMLAnchorElement>('a[href]');if(!link||link.target||link.hasAttribute('download'))return;
   const url=new URL(link.href,location.href);if(url.origin!==location.origin||url.pathname===location.pathname||!routes.has(url.pathname)||!routes.has(location.pathname))return;
   event.preventDefault();event.stopPropagation();if(pending.current)return;pending.current=true;document.dispatchEvent(new Event('nexus:navigate'));setPhase('exit');router.prefetch(url.pathname);
   timers.current.forEach(clearTimeout);timers.current=[];
   timers.current.push(setTimeout(()=>router.push(url.pathname+url.search+url.hash),motionDuration('route-exit')));
   timers.current.push(setTimeout(()=>{pending.current=false;setPhase('idle')},4000));
  }
  document.addEventListener('click',navigate,true);return()=>{document.removeEventListener('click',navigate,true);timers.current.forEach(clearTimeout)};
 },[router]);
 return <div className="nx-page-transition" data-phase={phase}>{children}</div>;
}



