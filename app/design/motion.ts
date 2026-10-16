/** Read the canonical CSS duration rather than duplicating timing in JavaScript. */
export function motionDuration(name:string){
 const value=getComputedStyle(document.documentElement).getPropertyValue(`--nx-${name}`).trim();
 return (Number.parseFloat(value)||0)*(value.endsWith('ms')?1:1000);
}
