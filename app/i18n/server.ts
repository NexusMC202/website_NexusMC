import {cookies} from 'next/headers';
import {dictionary} from './dictionary';
import {languageCookie,makeTranslator,validLocale} from './core';
export async function requestLocale(){return validLocale((await cookies()).get(languageCookie)?.value)}
export async function serverTranslator(){return makeTranslator(dictionary,await requestLocale())}
export async function translatedMetadata<T>(metadata:T):Promise<T>{
 const t=await serverTranslator();
 const translate=(value:unknown):unknown=>typeof value==='string'?t(value):Array.isArray(value)?value.map(translate):value&&typeof value==='object'&&!(value instanceof URL)?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,translate(item)])):value;
 return translate(metadata) as T;
}
