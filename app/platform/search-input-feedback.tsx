'use client';
import {useI18n} from '../i18n/provider';

import {useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type InputHTMLAttributes,type RefObject} from 'react';
import {reducedMotionRequested} from './motion-preference';
import {reconcileSearchLetters,type SearchLetter} from './search-letters';

let soundFallback=false;
function soundSnapshot(){try{return localStorage.getItem('nexus.search.sound')==='on'}catch{return soundFallback}}
function subscribeSound(listener:()=>void){window.addEventListener('storage',listener);window.addEventListener('nexus:search-sound',listener);return()=>{window.removeEventListener('storage',listener);window.removeEventListener('nexus:search-sound',listener)}}
function setSearchSound(next:boolean){soundFallback=next;try{localStorage.setItem('nexus.search.sound',next?'on':'off')}catch{}window.dispatchEvent(new Event('nexus:search-sound'))}
type Props=InputHTMLAttributes<HTMLInputElement>&{value:string;inputRef:RefObject<HTMLInputElement|null>};
export function SearchInputFeedback({inputRef,value,onChange,onCompositionStart,onCompositionEnd,onSelect,onScroll,...props}:Props){
 const {t} = useI18n();

 const sequence=useRef(0),snapshot=useRef<{value:string;letters:SearchLetter[]}>({value:'',letters:[]});
 const [letters,setLetters]=useState<SearchLetter[]>([]),[composing,setComposing]=useState(false),[selected,setSelected]=useState(false);
 const sound=useSyncExternalStore(subscribeSound,soundSnapshot,()=>false);
 const measure=useRef<CanvasRenderingContext2D|null>(null),inner=useRef<HTMLSpanElement>(null),audio=useRef<AudioContext|null>(null),lastPop=useRef(-Infinity),popCount=useRef(0),voices=useRef(new Set<OscillatorNode>());
 useEffect(()=>{const activeVoices=voices.current;return()=>{activeVoices.forEach(voice=>voice.stop());void audio.current?.close().catch(()=>{});audio.current=null}},[]);
 const sync=useCallback(()=>{const input=inputRef.current;if(input){if(!measure.current)measure.current=document.createElement("canvas").getContext("2d");const context=measure.current;if(context){const style=getComputedStyle(input);context.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;context.fontKerning="none";input.parentElement!.dataset.overflow=String(context.measureText(input.value).width>input.clientWidth-4)}}if(inner.current&&input)inner.current.style.transform=`translateX(${-input.scrollLeft}px)`},[inputRef]);
 useLayoutEffect(sync,[value,inputRef,letters,sync]);
 useEffect(()=>{const observer=new ResizeObserver(sync);if(inputRef.current)observer.observe(inputRef.current);return()=>observer.disconnect()},[inputRef,sync]);
 function update(next:string,animate:boolean){const old=snapshot.current.value===value?snapshot.current.letters:reconcileSearchLetters([],value,()=>++sequence.current,false);const result=reconcileSearchLetters(old,next,()=>++sequence.current,animate&&!reducedMotionRequested());snapshot.current={value:next,letters:result};setLetters(result)}
 function pop(){
  if(!sound||performance.now()-lastPop.current<110)return;
  try{
   const context=audio.current??(audio.current=new AudioContext());if(context.state==='suspended')void context.resume().catch(()=>{});if(context.state!=='running')return;
   lastPop.current=performance.now();if(process.env.NODE_ENV!=='production'&&inputRef.current)inputRef.current.dataset.searchPops=String(++popCount.current);const oscillator=context.createOscillator(),gain=context.createGain(),now=context.currentTime;
   oscillator.type='sine';oscillator.frequency.setValueAtTime(280,now);oscillator.frequency.exponentialRampToValueAtTime(160,now+.07);
   gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.035,now+.008);gain.gain.exponentialRampToValueAtTime(.0001,now+.085);
   oscillator.connect(gain);gain.connect(context.destination);voices.current.add(oscillator);oscillator.onended=()=>{voices.current.delete(oscillator);oscillator.disconnect();gain.disconnect()};oscillator.start(now);oscillator.stop(now+.09);
  }catch{/* Input remains usable when audio is unavailable. */}
 }
 const matching=letters.map(letter=>letter.text).join('')===value;
 const mirrored=value.length>0&&!composing&&!selected&&matching;
 return <><span className={`nx-search-text ${mirrored?'is-mirrored':''}`}>
 <input {...props} ref={inputRef} value={value} spellCheck={false} onChange={event=>{const native=event.nativeEvent as InputEvent;const typed=!composing&&!native.isComposing&&native.inputType==='insertText';update(event.currentTarget.value,typed);if(typed&&native.isTrusted&&native.data&&Array.from(native.data).length<=2)pop();onChange?.(event)}} onCompositionStart={event=>{setComposing(true);onCompositionStart?.(event)}} onCompositionEnd={event=>{setComposing(false);update(event.currentTarget.value,true);onCompositionEnd?.(event)}} onSelect={event=>{setSelected(event.currentTarget.selectionStart!==event.currentTarget.selectionEnd);sync();onSelect?.(event)}} onScroll={event=>{sync();onScroll?.(event)}}/>
 <span className="nx-search-letter-window" aria-hidden="true"><span className="nx-search-letter-line" ref={inner}>{(matching?letters:[]).map(letter=><span key={letter.id} data-letter-id={letter.id} className={letter.enter?'nx-search-letter is-entering':'nx-search-letter'}>{letter.text}</span>)}</span></span>
 </span><button type="button" className="nx-search-sound" aria-label={t("Звуки поиска")} aria-pressed={sound} title={sound?t("Выключить звуки поиска"):t("Включить звуки поиска")} onClick={()=>{const next=!sound;setSearchSound(next);if(next){try{const context=audio.current??(audio.current=new AudioContext());void context.resume().catch(()=>{})}catch{}}}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/>{sound?<path d="M16 8c3 2 3 6 0 8"/>:<path d="m17 9 4 6m0-6-4 6"/>}</svg></button></>;
}
