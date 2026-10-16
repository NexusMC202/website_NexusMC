"use client";
import { useEffect } from 'react';

/** Progressive enhancement: content is visible before hydration and without motion. */
export function SpatialMotion() {
  useEffect(() => {
    const root=document.querySelector<HTMLElement>('.nx-home, .nx-experience');
    if(!root)return;
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0;
    const targets=root.querySelectorAll<HTMLElement>('[data-reveal]');
    const studio=root.querySelector<HTMLElement>('.nx-studio-preview');
    function pointer(event:PointerEvent){if(!studio||preference.matches||event.pointerType==='touch')return;const rect=studio.getBoundingClientRect();studio.style.setProperty('--mx',String((event.clientX-rect.left)/rect.width-.5));studio.style.setProperty('--my',String((event.clientY-rect.top)/rect.height-.5))}
    function reset(){studio?.style.setProperty('--mx','0');studio?.style.setProperty('--my','0')}
    studio?.addEventListener('pointermove',pointer,{passive:true});studio?.addEventListener('pointerleave',reset);
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target)}
    }),{threshold:.08});
    targets.forEach(target=>observer.observe(target));
    function update(){frame=0;if(!root||preference.matches)return;const rect=root.getBoundingClientRect();root.style.setProperty('--scroll',String(Math.min(1,Math.max(0,-rect.top/window.innerHeight))));}
    function schedule(){if(!frame)frame=requestAnimationFrame(update)}
    function configure(){root?.classList.toggle('has-motion',!preference.matches);schedule()}
    configure();window.addEventListener('scroll',schedule,{passive:true});preference.addEventListener('change',configure);
    return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('scroll',schedule);preference.removeEventListener('change',configure);studio?.removeEventListener('pointermove',pointer);studio?.removeEventListener('pointerleave',reset);root.classList.remove('has-motion')};
  },[]);
  return null;
}
