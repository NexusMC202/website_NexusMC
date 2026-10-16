export type SearchLetter={id:number;text:string;enter:boolean};
const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'});
export function searchGraphemes(value:string){return Array.from(segmenter.segment(value),part=>part.segment)}
export function reconcileSearchLetters(previous:SearchLetter[],value:string,nextId:()=>number,animate:boolean){
 const parts=searchGraphemes(value);let prefix=0,suffix=0;
 while(prefix<previous.length&&prefix<parts.length&&previous[prefix].text===parts[prefix])prefix++;
 while(suffix<previous.length-prefix&&suffix<parts.length-prefix&&previous[previous.length-1-suffix].text===parts[parts.length-1-suffix])suffix++;
 const inserted=parts.length-prefix-suffix;
 return [...previous.slice(0,prefix),...parts.slice(prefix,parts.length-suffix).map(text=>({id:nextId(),text,enter:animate&&inserted<=4})),...previous.slice(previous.length-suffix)];
}
