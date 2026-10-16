'use client';
import {useEffect,useRef} from 'react';
import {useNexusTheme} from './theme';
import {ObsidianScene} from './obsidian-scene';
import {usePathname} from 'next/navigation';
import {reducedMotionRequested} from './motion-preference';
const lightRoutes=new Set(['/','/discover','/community','/creator','/projects','/download','/profile','/login','/support']);
/** One persistent decorative scene; input never enters React state. */
export function GlobalBackground(){
 const theme=useNexusTheme();
 const path=usePathname(),root=useRef<HTMLDivElement>(null);
 const variant=path==='/'?'home':lightRoutes.has(path)?(['/login','/profile'].includes(path)?'quiet':'directory'):'quiet';
 const tone=lightRoutes.has(path)||path.startsWith('/profile/')?'light':'dark';
 useEffect(()=>{
  const node=root.current;if(!node)return;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)'),fine=matchMedia('(hover: hover) and (pointer: fine)');
  let frame=0,x=0,y=0,tx=0,ty=0,last=0;
  const enabled=()=>fine.matches&&!reducedMotionRequested()&&!document.hidden;
  function tick(time:number){frame=0;const dt=Math.min(.05,(time-last)/1000||.016);last=time;const a=1-Math.exp(-5*dt);x+=(tx-x)*a;y+=(ty-y)*a;node!.style.setProperty('--bg-x',`${x.toFixed(3)}px`);node!.style.setProperty('--bg-y',`${y.toFixed(3)}px`);if(Math.abs(x-tx)+Math.abs(y-ty)>.02&&enabled())frame=requestAnimationFrame(tick)}
  function schedule(){if(!frame){last=performance.now();frame=requestAnimationFrame(tick)}}
  function pointer(e:PointerEvent){if(!enabled()||e.pointerType==='touch'||!e.isTrusted)return;tx=(e.clientX/innerWidth-.5)*16;ty=(e.clientY/innerHeight-.5)*12;schedule()}
  function reset(){tx=ty=0;if(enabled())schedule();else{cancelAnimationFrame(frame);frame=0;x=y=0;node!.style.setProperty('--bg-x','0px');node!.style.setProperty('--bg-y','0px')}}
  function configure(){node!.dataset.paused=String(document.hidden||reducedMotionRequested());reset()}
  configure();window.addEventListener('pointermove',pointer,{passive:true});document.documentElement.addEventListener('pointerleave',reset);window.addEventListener('blur',reset);document.addEventListener('visibilitychange',configure);reduce.addEventListener('change',configure);fine.addEventListener('change',configure);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('pointermove',pointer);document.documentElement.removeEventListener('pointerleave',reset);window.removeEventListener('blur',reset);document.removeEventListener('visibilitychange',configure);reduce.removeEventListener('change',configure);fine.removeEventListener('change',configure)};
 },[]);
 return <div ref={root} className="nx-global-background" data-variant={variant} data-tone={tone} aria-hidden="true">
 {theme==='obsidian'?<ObsidianScene/>:<>
  <div className="nx-ambient-glow"/>
  <div className="nx-background-depth nx-background-far"><svg className="nx-ribbon-scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" focusable="false">
   <defs>
    <linearGradient id="nx-ribbon-fold" x1="0" y1="0" x2="1" y2=".8"><stop stopColor="var(--bg-ribbon-shadow)"/><stop offset=".26" stopColor="var(--bg-ribbon-mid)"/><stop offset=".44" stopColor="var(--bg-ribbon-light)"/><stop offset=".58" stopColor="var(--bg-ribbon-mid)"/><stop offset=".62" stopColor="var(--bg-ribbon-light)"/><stop offset=".7" stopColor="var(--bg-ribbon-mid)"/><stop offset="1" stopColor="var(--bg-ribbon-shadow)"/></linearGradient>
    <linearGradient id="nx-ribbon-edge" x2=".5" y2="1"><stop stopColor="var(--bg-ribbon-light)"/><stop offset="1" stopColor="var(--bg-ribbon-mid)"/></linearGradient>
   </defs>
   <g className="nx-ribbon nx-ribbon-left"><path className="nx-ribbon-under" d="M-220 160C80 90 300 150 290 350C280 530 90 520 32 674C-10 782 112 915 260 1100L112 1150C-152 910-200 741-80 568C20 422 165 443 159 337C153 243-46 276-220 306Z"/><path fill="url(#nx-ribbon-fold)" d="M-230 140C70 70 290 130 280 330C270 510 80 500 22 654C-20 762 102 895 250 1080L102 1130C-162 890-210 721-90 548C10 402 155 423 149 317C143 223-56 256-230 286Z"/><path fill="none" stroke="url(#nx-ribbon-edge)" strokeWidth="3" d="M-230 140C70 70 290 130 280 330C270 510 80 500 22 654C-20 762 102 895 250 1080"/></g>
   <g className="nx-ribbon nx-ribbon-right"><path className="nx-ribbon-under" d="M1420-180C1180 95 1190 212 1430 295C1660 375 1740 462 1565 624C1450 730 1320 765 1180 1120L1300 1140C1465 824 1590 802 1742 640C1960 404 1740 253 1505 194C1310 143 1350 51 1550-130Z"/><path fill="url(#nx-ribbon-fold)" d="M1400-200C1160 75 1170 192 1410 275C1640 355 1720 442 1545 604C1430 710 1300 745 1160 1100L1280 1120C1445 804 1570 782 1722 620C1940 384 1720 233 1485 174C1290 123 1330 31 1530-150Z"/><path fill="none" stroke="url(#nx-ribbon-edge)" strokeWidth="3" d="M1400-200C1160 75 1170 192 1410 275C1640 355 1720 442 1545 604C1430 710 1300 745 1160 1100"/></g>
  </svg></div>
  <div className="nx-background-depth nx-background-near"><div className="nx-glass-shape nx-glass-arc"/><div className="nx-glass-shape nx-glass-prism"/></div>
 </>}
 </div>;
}
