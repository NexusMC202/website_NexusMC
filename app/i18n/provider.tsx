'use client';
import {createContext,useContext,useEffect,useLayoutEffect,useMemo,useRef,useSyncExternalStore,type Context,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {dictionary} from './dictionary';
import {languageCookie,languageKey,makeTranslator,validLocale,type Locale} from './core';
// vinext may resolve a client boundary through multiple SSR module IDs (including HMR).
// Share the Context object, never a request's locale value.
const contextKey=Symbol.for('nexus.locale.context');
const contexts=globalThis as typeof globalThis & {[contextKey]?:Context<Locale>};
const InitialLocale=contexts[contextKey]??(contexts[contextKey]=createContext<Locale>('ru'));
function snapshot(){return validLocale(document.documentElement.lang)}
export function applyLanguage(locale:Locale,persist=true){
 document.documentElement.lang=locale;
 if(persist){
  try{document.cookie=`${languageCookie}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol==='https:'?'; Secure':''}`}catch{/* In-memory locale still works when cookies are blocked. */}
  try{localStorage.setItem(languageKey,locale)}catch{/* The cookie remains the SSR preference. */}
 }
 window.dispatchEvent(new Event('nexus:locale'));
}
// Keep the old rendered frame until server-authored and client copy agree.
let languageTransition:Promise<void>|null=null;
let acknowledgeLanguage:((locale:Locale)=>void)|null=null;
export function transitionLanguage(locale:Locale):Promise<void>{
 if(languageTransition)return languageTransition;
 const update=()=>new Promise<void>(resolve=>{
  const finish=()=>{clearTimeout(timeout);acknowledgeLanguage=null;resolve()};
  const timeout=setTimeout(finish,2500);
  acknowledgeLanguage=committed=>{if(committed===locale)finish()};
  applyLanguage(locale);
 });
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.nxMotion==='reduce';
 const transitionDocument=document as Document & {startViewTransition?:(update:()=>Promise<void>)=>{finished:Promise<void>}};
 document.documentElement.dataset.localeTransition='active';
 const animation=!reduced&&transitionDocument.startViewTransition
  ?transitionDocument.startViewTransition(update).finished.catch(()=>{})
  :update();
 languageTransition=animation.finally(()=>{delete document.documentElement.dataset.localeTransition;languageTransition=null});
 return languageTransition;
}
function LocaleCommit({locale}:{locale:Locale}){
 useLayoutEffect(()=>{acknowledgeLanguage?.(locale)},[locale]);return null
}
function subscribe(notify:()=>void){
 const storage=(event:StorageEvent)=>{if(event.key===languageKey||event.key===null)applyLanguage(validLocale(event.newValue))};
 window.addEventListener('nexus:locale',notify);window.addEventListener('storage',storage);
 return()=>{window.removeEventListener('nexus:locale',notify);window.removeEventListener('storage',storage)};
}
function LocaleRefresh(){const {locale}=useI18n();const previous=useRef(locale);const router=useRouter();useEffect(()=>{if(previous.current!==locale){previous.current=locale;router.refresh()}},[locale,router]);return null}
function LocalizedValidation(){const {locale,t}=useI18n();useEffect(()=>{
 const reset=(event:Event)=>{const input=event.target;if(input instanceof HTMLInputElement||input instanceof HTMLTextAreaElement||input instanceof HTMLSelectElement){if(input.dataset.nexusValidation){input.setCustomValidity('');delete input.dataset.nexusValidation}}};
 const invalid=(event:Event)=>{const input=event.target;if(!(input instanceof HTMLInputElement||input instanceof HTMLTextAreaElement||input instanceof HTMLSelectElement)||input.validity.customError&&!input.dataset.nexusValidation)return;const v=input.validity;const message=v.valueMissing?t('Заполните это поле.'):v.typeMismatch?t('Проверьте формат введённых данных.'):v.tooShort?t('Введите не менее {min} символов.',{min:(input as HTMLInputElement).minLength}):v.tooLong?t('Введите не более {max} символов.',{max:(input as HTMLInputElement).maxLength}):t('Проверьте формат введённых данных.');input.setCustomValidity(message);input.dataset.nexusValidation=locale};
 document.addEventListener('invalid',invalid,true);document.addEventListener('input',reset,true);document.addEventListener('change',reset,true);
 return()=>{document.removeEventListener('invalid',invalid,true);document.removeEventListener('input',reset,true);document.removeEventListener('change',reset,true);document.querySelectorAll<HTMLInputElement>('[data-nexus-validation]').forEach(input=>{input.setCustomValidity('');delete input.dataset.nexusValidation})};
},[locale,t]);return null}
export function LocaleProvider({locale,children}:{locale:Locale;children:ReactNode}){return <InitialLocale.Provider value={locale}><LocaleCommit locale={locale}/><LocaleRefresh/><LocalizedValidation/>{children}</InitialLocale.Provider>}
export function useI18n(){const initial=useContext(InitialLocale);const locale=useSyncExternalStore(subscribe,snapshot,()=>initial);return useMemo(()=>{const t=makeTranslator(dictionary,locale);return {locale,t,message:(source:string)=>{const translated=t(source);return !source||dictionary[source]||translated!==source?translated:t('Не удалось выполнить действие. Попробуйте ещё раз.')}}},[locale])}
export function LanguageToggle(){const {locale,t}=useI18n();return <button type="button" className="nx-control nx-theme-toggle nx-language-toggle" aria-label={t('Язык: {language}. Переключить на {next}',{language:locale.toUpperCase(),next:locale==='ru'?'English':'Русский'})} onClick={()=>{void transitionLanguage(locale==='ru'?'en':'ru')}}><span aria-hidden="true">{locale.toUpperCase()}</span><span aria-hidden="true">/ {locale==='ru'?'EN':'RU'}</span></button>}
/** For server-authored constant copy passed into shared client primitives. */
export function LocalizedText({text}:{text:string}){const {t}=useI18n();return <>{t(text)}</>}
