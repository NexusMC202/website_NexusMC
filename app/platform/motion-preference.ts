/** A development-only override exercises the exact reduced-motion branch in previews. */
export function reducedMotionRequested(){
 return matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.nxMotion==='reduce';
}
